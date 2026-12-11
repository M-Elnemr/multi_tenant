package com.platform.resume;

import com.platform.files.FileStorage;
import com.platform.files.FileStorage.Bucket;
import com.platform.files.ImageProcessor;
import com.platform.shared.BusinessException;
import com.platform.shared.Rows;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Files of the resume product. Everything lives in the PRIVATE bucket under resume/{account}/{file}/; two access paths exist and never mix:
 * the owner's authenticated one (any file), and the public one (only portfolio pictures, only while that person's website is published and public).
 * Uploads are checked by their real bytes, pictures are re-encoded (EXIF/GPS and appended payloads are dropped), and quotas keep one account from filling the disk.
 */
@Service
public class ResumeFiles {
    private static final Logger log = LoggerFactory.getLogger(ResumeFiles.class);
    static final Set<String> IMAGE_KINDS = Set.of("AVATAR", "COVER", "PROJECT_IMAGE", "OG");
    static final Set<String> DOC_KINDS = Set.of("CERTIFICATE", "DOCUMENT");
    private static final long MAX_BYTES = 6L * 1024 * 1024;
    private static final long MAX_TOTAL = 150L * 1024 * 1024;
    private static final int MAX_FILES = 200;

    public record Content(byte[] data, String contentType, String filename, boolean image) {}

    private final JdbcClient jdbc;
    private final FileStorage storage;
    private final ImageProcessor images;

    public ResumeFiles(JdbcClient jdbc, FileStorage storage, ImageProcessor images) {
        this.jdbc = jdbc;
        this.storage = storage;
        this.images = images;
    }

    private static String sniff(byte[] b) {
        if (b.length > 4 && b[0] == '%' && b[1] == 'P' && b[2] == 'D' && b[3] == 'F') return "application/pdf";
        if (b.length > 3 && (b[0] & 0xff) == 0xFF && (b[1] & 0xff) == 0xD8 && (b[2] & 0xff) == 0xFF) return "image/jpeg";
        if (b.length > 8 && (b[0] & 0xff) == 0x89 && b[1] == 'P' && b[2] == 'N' && b[3] == 'G') return "image/png";
        return null;
    }

    @Transactional
    public Map<String, Object> upload(UUID account, String kind, String originalName, byte[] raw, String title, UUID replaces) {
        boolean image = IMAGE_KINDS.contains(kind);
        if (!image && !DOC_KINDS.contains(kind)) throw RV.bad("kind", "invalid");
        if (raw == null || raw.length == 0) throw RV.bad("file", "required");
        if (raw.length > MAX_BYTES) throw BusinessException.badRequest("FILE_TOO_LARGE", "The file is larger than 6 MB").with("maxMb", 6);
        String type = sniff(raw);
        if (type == null || (image && type.equals("application/pdf"))) throw BusinessException.badRequest("FILE_TYPE_NOT_ALLOWED", image ? "Only JPG and PNG pictures are allowed" : "Only PDF, JPG and PNG files are allowed");
        long count = jdbc.sql("SELECT count(*) FROM resume.files WHERE account_id = :a AND NOT superseded").param("a", account).query(Long.class).single();
        long total = jdbc.sql("SELECT coalesce(sum(size_bytes),0) FROM resume.files WHERE account_id = :a").param("a", account).query(Long.class).single();
        if (count >= MAX_FILES || total + raw.length > MAX_TOTAL) throw BusinessException.conflict("STORAGE_FULL", "You reached the storage limit of your account");

        UUID id = UUID.randomUUID();
        String base = "resume/" + account + "/" + id;
        String name = RV.clean(originalName == null ? "" : originalName.replaceAll("[\\\\/]", "_"), false);
        if (name.length() > 180) name = name.substring(0, 180);
        Integer w = null, h = null;
        long size = 0;
        String ctype = type;
        try {
            if (type.equals("application/pdf")) {
                storage.put(Bucket.PRIVATE, base + "/original", raw, type, "private, max-age=0");
                size = raw.length;
            } else {
                List<ImageProcessor.Variant> vs = images.process(raw, type);
                for (ImageProcessor.Variant v : vs) {
                    storage.put(Bucket.PRIVATE, base + "/" + v.name(), v.data(), v.contentType(), "private, max-age=0");
                    size += v.data().length;
                    if (v.name().equals("original")) { w = v.width(); h = v.height(); ctype = v.contentType(); }
                }
            }
        } catch (IOException e) {
            throw new IllegalStateException("Could not store the file", e);
        }
        UUID group = id;
        int version = 1;
        if (replaces != null) {
            var old = jdbc.sql("SELECT group_id, version, kind FROM resume.files WHERE id = :i AND account_id = :a").param("i", replaces).param("a", account).query().listOfRows().stream().findFirst()
                    .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "File not found"));
            if (!kind.equals(old.get("kind"))) throw RV.bad("kind", "invalid");
            group = (UUID) old.get("group_id");
            version = ((Number) old.get("version")).intValue() + 1;
            jdbc.sql("UPDATE resume.files SET superseded = TRUE WHERE group_id = :g AND account_id = :a").param("g", group).param("a", account).update();
        }
        jdbc.sql("""
                INSERT INTO resume.files (id, account_id, kind, visibility, storage_key, content_type, size_bytes, original_name, title, width, height, group_id, version)
                VALUES (:i, :a, :k, :v, :s, :c, :z, :n, :t, :w, :h, :g, :ver)
                """).param("i", id).param("a", account).param("k", kind).param("v", image ? "PUBLIC" : "PRIVATE").param("s", base).param("c", ctype).param("z", size).param("n", name)
                .param("t", RV.clean(title, false).length() > 200 ? "" : RV.clean(title, false)).param("w", w).param("h", h).param("g", group).param("ver", version).update();
        return file(account, id);
    }

    public Map<String, Object> file(UUID account, UUID id) {
        return Rows.camel(jdbc.sql("SELECT id, kind, visibility, content_type, size_bytes, original_name, title, width, height, group_id, version, superseded, created_at FROM resume.files WHERE id = :i AND account_id = :a")
                .param("i", id).param("a", account).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "File not found")));
    }

    /** The library: documents and certificates (current versions first, older versions after). Pictures that belong to the website are managed from the website screens. */
    public List<Map<String, Object>> library(UUID account) {
        return Rows.camel(jdbc.sql("""
                SELECT id, kind, visibility, content_type, size_bytes, original_name, title, version, superseded, group_id, created_at FROM resume.files
                WHERE account_id = :a AND kind IN ('CERTIFICATE','DOCUMENT') ORDER BY superseded, created_at DESC LIMIT 300
                """).param("a", account).query().listOfRows());
    }

    public Map<String, Object> usage(UUID account) {
        var r = jdbc.sql("SELECT count(*) AS files, coalesce(sum(size_bytes),0) AS bytes FROM resume.files WHERE account_id = :a").param("a", account).query().listOfRows().get(0);
        return Map.of("files", r.get("files"), "bytes", r.get("bytes"), "maxBytes", MAX_TOTAL, "maxFiles", MAX_FILES);
    }

    @Transactional
    public void setTitle(UUID account, UUID id, String title) {
        jdbc.sql("UPDATE resume.files SET title = :t WHERE id = :i AND account_id = :a").param("t", RV.str(title, "title", 200, false)).param("i", id).param("a", account).update();
    }

    private Content read(Map<String, Object> f, String variant) {
        String base = (String) f.get("storage_key");
        boolean image = IMAGE_KINDS.contains(f.get("kind")) || String.valueOf(f.get("content_type")).startsWith("image/");
        String v = image ? (Set.of("original", "medium", "thumb").contains(variant) ? variant : "original") : "original";
        try {
            byte[] data = storage.get(Bucket.PRIVATE, base + "/" + v);
            String name = (String) f.get("original_name");
            return new Content(data, (String) f.get("content_type"), name == null || name.isBlank() ? "file" : name, image);
        } catch (IOException e) {
            throw BusinessException.notFound("RESOURCE_NOT_FOUND", "File not found");
        }
    }

    /** The owner's own file (any kind). Another person's id answers exactly like a missing one. */
    public Content ownerContent(UUID account, UUID id, String variant) {
        var f = jdbc.sql("SELECT storage_key, kind, content_type, original_name FROM resume.files WHERE id = :i AND account_id = :a").param("i", id).param("a", account).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "File not found"));
        return read(f, variant);
    }

    /** A portfolio picture for visitors: PUBLIC pictures only, and only while the owner's website is published and public. */
    public Content publicContent(UUID id, String variant) {
        var f = jdbc.sql("""
                SELECT f.storage_key, f.kind, f.content_type, f.original_name FROM resume.files f JOIN resume.profiles p ON p.account_id = f.account_id
                WHERE f.id = :i AND f.visibility = 'PUBLIC' AND NOT f.superseded AND p.published AND p.visibility = 'PUBLIC'
                """).param("i", id).query().listOfRows().stream().findFirst().orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "File not found"));
        return read(f, variant);
    }

    /** Removes a file (and, when it was the picture of a profile, project or certificate, the reference to it). */
    @Transactional
    public void delete(UUID account, UUID id) {
        var f = jdbc.sql("SELECT storage_key, group_id, kind FROM resume.files WHERE id = :i AND account_id = :a").param("i", id).param("a", account).query().listOfRows().stream().findFirst()
                .orElseThrow(() -> BusinessException.notFound("RESOURCE_NOT_FOUND", "File not found"));
        jdbc.sql("UPDATE resume.profiles SET avatar_file_id = CASE WHEN avatar_file_id = :i THEN NULL ELSE avatar_file_id END, cover_file_id = CASE WHEN cover_file_id = :i THEN NULL ELSE cover_file_id END, og_file_id = CASE WHEN og_file_id = :i THEN NULL ELSE og_file_id END WHERE account_id = :a").param("i", id).param("a", account).update();
        jdbc.sql("UPDATE resume.certificates SET file_id = NULL WHERE file_id = :i AND account_id = :a").param("i", id).param("a", account).update();
        jdbc.sql("DELETE FROM resume.files WHERE id = :i AND account_id = :a").param("i", id).param("a", account).update();
        removeObjects((String) f.get("storage_key"));
        // deleting the newest version brings the previous one back
        jdbc.sql("""
                UPDATE resume.files SET superseded = FALSE WHERE id = (SELECT id FROM resume.files WHERE group_id = :g AND account_id = :a ORDER BY version DESC LIMIT 1)
                """).param("g", f.get("group_id")).param("a", account).update();
    }

    private void removeObjects(String base) {
        try { storage.deletePrefix(Bucket.PRIVATE, base + "/"); } catch (IOException | RuntimeException e) { log.warn("Could not remove stored file {}: {}", base, e.getMessage()); }
    }

    /** Account deletion: every stored object of the account goes first (rows follow by cascade). */
    public void deleteAllOf(UUID account) {
        for (String base : jdbc.sql("SELECT storage_key FROM resume.files WHERE account_id = :a").param("a", account).query(String.class).list()) removeObjects(base);
        try { storage.deletePrefix(Bucket.PRIVATE, "resume/" + account + "/"); } catch (IOException | RuntimeException e) { log.warn("Could not remove the folder of an account: {}", e.getMessage()); }
    }

    /** True when the file is the account's own picture of one of the given kinds (used before a profile, project or certificate points at it). */
    boolean owns(UUID account, UUID file, Set<String> kinds) {
        return file != null && jdbc.sql("SELECT count(*) FROM resume.files WHERE id = :i AND account_id = :a AND kind IN (:k) AND NOT superseded").param("i", file).param("a", account).param("k", kinds).query(Long.class).single() > 0;
    }

    Map<String, Object> usageMap(UUID account) { return new LinkedHashMap<>(usage(account)); }
}
