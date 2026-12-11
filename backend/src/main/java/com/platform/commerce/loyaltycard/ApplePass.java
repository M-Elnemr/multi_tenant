package com.platform.commerce.loyaltycard;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.bouncycastle.cert.jcajce.JcaCertStore;
import org.bouncycastle.cms.CMSProcessableByteArray;
import org.bouncycastle.cms.CMSSignedDataGenerator;
import org.bouncycastle.cms.jcajce.JcaSignerInfoGeneratorBuilder;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;

/**
 * Builds a signed Apple Wallet pass (.pkpass): pass.json and the pictures, a manifest.json with the SHA-1 of every file, and a detached PKCS#7 signature of the
 * manifest made with the Pass Type ID certificate (Apple's WWDR certificate in the chain). See developer.apple.com/documentation/walletpasses/building-a-pass.
 */
public final class ApplePass {
    private static final ObjectMapper JSON = new ObjectMapper();

    private ApplePass() {}

    /** files: name -> bytes (pass.json, icon.png, icon@2x.png, logo.png ...). Returns the zipped, signed pass. */
    public static byte[] build(Map<String, byte[]> files, WalletConfig.Apple apple) {
        try {
            Map<String, String> manifest = new LinkedHashMap<>();
            for (var e : files.entrySet()) manifest.put(e.getKey(), HexFormat.of().formatHex(MessageDigest.getInstance("SHA-1").digest(e.getValue())));
            byte[] manifestBytes = JSON.writeValueAsBytes(manifest);
            byte[] signature = sign(manifestBytes, apple);
            var out = new ByteArrayOutputStream();
            try (var zip = new ZipOutputStream(out)) {
                for (var e : files.entrySet()) put(zip, e.getKey(), e.getValue());
                put(zip, "manifest.json", manifestBytes);
                put(zip, "signature", signature);
            }
            return out.toByteArray();
        } catch (Exception e) {
            throw new IllegalStateException("The Apple Wallet card could not be signed", e);
        }
    }

    static byte[] sign(byte[] data, WalletConfig.Apple apple) throws Exception {
        var gen = new CMSSignedDataGenerator();
        var signer = new JcaContentSignerBuilder("SHA256withRSA").build(apple.key());
        gen.addSignerInfoGenerator(new JcaSignerInfoGeneratorBuilder(new JcaDigestCalculatorProviderBuilder().build()).build(signer, apple.cert()));
        gen.addCertificates(new JcaCertStore(List.of(apple.cert(), apple.wwdr())));
        return gen.generate(new CMSProcessableByteArray(data), false).getEncoded();   // detached: the manifest itself is not inside the signature
    }

    private static void put(ZipOutputStream zip, String name, byte[] data) throws Exception {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(data);
        zip.closeEntry();
    }

    static byte[] json(Object o) {
        try { return JSON.writeValueAsString(o).getBytes(StandardCharsets.UTF_8); } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
