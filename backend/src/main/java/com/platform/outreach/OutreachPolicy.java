package com.platform.outreach;

import com.platform.chat.unofficial.HumanPolicy;
import java.time.Duration;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * How an outreach campaign behaves like a person: the same WhatsApp rhythm as the shops' ads (5-15 s between messages, a break every 40-80 messages) plus a
 * gentle warm-up ramp for a new number (10, 15, 20, 30, 40, 60, 80, 100 a day) and quiet hours: no ads between 22:00 and 08:00 Cairo time.
 */
public final class OutreachPolicy {
    private OutreachPolicy() {}

    static final ZoneId CAIRO = ZoneId.of("Africa/Cairo");
    static final int QUIET_FROM = 22, QUIET_TO = 8;
    private static final HumanPolicy POLICY = new HumanPolicy(new HumanPolicy.Profile("outreach", false, 5, 15, 0, 40, 80, 60, 180, 0, 100, new int[] {10, 15, 20, 30, 40, 60, 80, 100}, 0, 0,
            1000, 1, 3, 0, 40, 0, 0, 4000, 10, 0, 0, 0));

    public static HumanPolicy policy() { return POLICY; }

    public static boolean quiet(ZonedDateTime local) { int h = local.getHour(); return h >= QUIET_FROM || h < QUIET_TO; }

    /** The next moment ads may go out: now, or 08:00 when it is quiet. */
    public static ZonedDateTime nextAllowed(ZonedDateTime now) {
        ZonedDateTime l = now.withZoneSameInstant(CAIRO);
        if (!quiet(l)) return l;
        ZonedDateTime morning = l.withHour(QUIET_TO).withMinute(0).withSecond(0).withNano(0);
        return l.getHour() >= QUIET_FROM ? morning.plusDays(1) : morning;
    }

    /** Midnight-ish reset for the daily cap: 08:00 tomorrow (never inside quiet hours). */
    public static ZonedDateTime tomorrowMorning(ZonedDateTime now) {
        return now.withZoneSameInstant(CAIRO).plusDays(1).withHour(QUIET_TO).withMinute(5).withSecond(0).withNano(0);
    }

    public static Duration pause(HumanPolicy p, java.util.Random r) { return Duration.ofMillis(p.gapMillis(r)); }
}
