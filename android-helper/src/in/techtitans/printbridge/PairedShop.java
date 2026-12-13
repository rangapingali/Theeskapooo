
package in.techtitans.printbridge;

import android.content.SharedPreferences;
import android.security.keystore.*;
import android.util.Base64;
import java.security.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.net.*;
import java.io.*;
import java.util.Arrays;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

final class PairedShop {
    static final String SITE="https://theeskapooo.onrender.com";
    static final String ALIAS="studio-device-v3";
    private final SharedPreferences prefs;
    PairedShop(SharedPreferences p){prefs=p;}
    String shop(){return prefs.getString("shop","");}
    String id(){return prefs.getString("device","");}
    private SecretKey key() throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(ks.containsAlias(ALIAS))return (SecretKey)ks.getKey(ALIAS,null);
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    private String secret() throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(prefs.getString("iv",""),2)));
        return new String(c.doFinal(Base64.decode(prefs.getString("sealed",""),2)),StandardCharsets.UTF_8);
    }
    void pair(String shop,String code) throws Exception{
        if(!shop.matches("[a-z][a-z0-9-]{2,39}")||!code.matches("[0-9a-f]{20}"))throw new IOException("Check the shop ID and 20-character pairing code.");
        JSONObject reply=new JSONObject(new String(request(shop,"pair",code,new JSONObject().put("platform","android"),16384),StandardCharsets.UTF_8));
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        byte[] sealed=c.doFinal(reply.getString("secret").getBytes(StandardCharsets.UTF_8));
        if(!prefs.edit().clear().putString("device",reply.getString("device")).putString("shop",shop)
            .putString("iv",Base64.encodeToString(c.getIV(),2)).putString("sealed",Base64.encodeToString(sealed,2)).commit())throw new IOException("Pairing could not be saved. Revoke this device in the dashboard.");
    }
    byte[] call(String route,String ticket,JSONObject body) throws Exception{
        return request(shop(),route,ticket,body,route.equals("redeem")?50*1024*1024:16384);
    }
    private byte[] request(String shop,String route,String token,JSONObject body,int maximum)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(SITE+"/api/mobile-print/"+route).openConnection();
        c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(12000);c.setReadTimeout(90000);
        c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
        c.setRequestProperty("X-Shop-Id",shop);c.setRequestProperty("Authorization","Bearer "+token);
        if(!route.equals("pair"))c.setRequestProperty("X-Print-Device",secret());
        byte[] bytes=body.toString().getBytes(StandardCharsets.UTF_8);c.setFixedLengthStreamingMode(bytes.length);
        try{
            try(OutputStream out=c.getOutputStream()){out.write(bytes);}
            if(c.getResponseCode()!=200)throw new IOException("Request declined ("+c.getResponseCode()+"). Check pairing, shop, ticket and payment.");
            byte[] data;
            if(route.equals("redeem")){
                long length=Long.parseLong(c.getHeaderField("X-PDF-Bytes"));
                if(length<5||length>maximum)throw new IOException("Invalid PDF length.");
                data=new byte[(int)length];
                try(DataInputStream stream=new DataInputStream(c.getInputStream())){stream.readFully(data);}
            }else data=Ipp.read(c.getInputStream(),maximum);
            if(route.equals("redeem")){
                String digest=c.getHeaderField("X-PDF-SHA256");
                if(!"application/pdf".equalsIgnoreCase(c.getContentType())||digest==null||
                   !MessageDigest.isEqual(MessageDigest.getInstance("SHA-256").digest(data),Base64.decode(digest,2))
                   ||data.length<5||!new String(data,0,5,StandardCharsets.US_ASCII).equals("%PDF-")){
                    Arrays.fill(data,(byte)0);throw new IOException("PDF verification failed.");
                }
            }
            return data;
        }finally{c.disconnect();}
    }
}
