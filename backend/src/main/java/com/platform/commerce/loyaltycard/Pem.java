package com.platform.commerce.loyaltycard;

import java.security.KeyFactory;
import java.security.PrivateKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.Base64;

final class Pem {
    private Pem() {}

    /** A PKCS#8 RSA private key in PEM ("-----BEGIN PRIVATE KEY-----"), as Google service account files carry it. */
    static PrivateKey privateKey(String pem) throws Exception {
        String b64 = pem.replaceAll("-----[A-Z ]+-----", "").replaceAll("\\s", "");
        return KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(b64)));
    }
}
