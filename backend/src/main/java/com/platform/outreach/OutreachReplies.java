package com.platform.outreach;

import org.springframework.stereotype.Service;

/**
 * Where an incoming message from a business goes next. The assistant that answers (AI or the fixed menu bot) is a later step: until then a message simply waits in
 * the admin inbox for a person. Kept as its own class so that step plugs in here without touching the webhook code.
 */
@Service
public class OutreachReplies {
    /** @param text the message text, null for a photo / voice note */
    public void onMessage(long channelId, long conversationId, String text) {
        // no automatic answer yet: the conversation is unread in the admin inbox
    }
}
