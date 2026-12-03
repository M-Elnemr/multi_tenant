package com.platform;

import static org.assertj.core.api.Assertions.assertThat;

import com.platform.chat.MetaChannelService;
import com.platform.chat.SocialBridge;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.util.ReflectionTestUtils;

/** A channel connected under the production rule starts with every auto-reply OFF: nothing is answered until the owner turns it on. */
@TestPropertySource(properties = "app.channels.new-off=true")
class NewChannelAutoReplyOffIntegrationTest extends IntegrationTestBase {
    @Autowired MetaChannelService channels;
    @Autowired JdbcClient jdbc;
    @Autowired SocialBridge bridge;

    @Test
    void aNewlyConnectedChannelStartsWithAutoReplyOff() throws Exception {
        assertThat((Boolean) ReflectionTestUtils.getField(channels, "newOff")).isTrue();
        Tenant t = onboard("STORE");
        UUID tenant = jdbc.sql("SELECT id FROM core.tenants WHERE slug = :s").param("s", t.slug()).query(UUID.class).single();
        String account = "acct" + uniq();
        bridge.upsertChannel(tenant, null, "TELEGRAM", account, "Shop bot", "secret", "owner", true);
        var row = jdbc.sql("SELECT reply_mode, comment_mode, dm_mode FROM chat.channels WHERE tenant_id = :t AND external_id = :e").param("t", tenant).param("e", account).query().singleRow();
        assertThat(row.get("reply_mode")).isEqualTo("OFF");
        assertThat(row.get("comment_mode")).isEqualTo("OFF");
        assertThat(row.get("dm_mode")).isEqualTo("OFF");
    }
}
