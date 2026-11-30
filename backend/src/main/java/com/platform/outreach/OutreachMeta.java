package com.platform.outreach;

/** Facebook / Instagram side of the outreach module (filled in with the Meta channels). */
public interface OutreachMeta {
    /** Sends a direct message from the page/account of {@code channelId} to the person with this page-scoped id; returns the platform's message id. */
    String sendMessage(long channelId, String recipientId, String text);
}
