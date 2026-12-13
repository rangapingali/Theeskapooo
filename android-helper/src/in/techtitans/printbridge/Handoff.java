
package in.techtitans.printbridge;
import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.*;
import android.provider.OpenableColumns;
import java.io.*;
import java.util.*;

/** Private, expiring content grant. No external storage and no original file names. */
public final class Handoff extends ContentProvider {
    private static byte[] document;
    private static Uri current;
    private static long deadline;
    private static int readers;
    static synchronized Intent share(Context context,byte[] data){
        if(current!=null)clear(context,current);
        document=data;
        final Uri uri=Uri.parse("content://in.techtitans.printbridge.pdf/"+UUID.randomUUID()+"/print.pdf");
        current=uri;deadline=SystemClock.elapsedRealtime()+120000;
        Context app=context.getApplicationContext();
        new Handler(Looper.getMainLooper()).postDelayed(()->clear(app,uri),120000);
        Intent send=new Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM,uri);
        send.setClipData(ClipData.newRawUri("print.pdf",uri));
        send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        return Intent.createChooser(send,"Choose your trusted printer app");
    }
    static synchronized void clear(Context context,Uri uri){
        if(current==null||!current.equals(uri))return;
        Arrays.fill(document,(byte)0);document=null;current=null;
        context.revokeUriPermission(uri,Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }
    private static boolean valid(Uri uri){return uri.equals(current)&&SystemClock.elapsedRealtime()<deadline;}
    public boolean onCreate(){return true;}
    public String getType(Uri uri){return "application/pdf";}
    public Cursor query(Uri uri,String[] projection,String where,String[] values,String order){
        synchronized(Handoff.class){
            if(!valid(uri))return null;
            MatrixCursor cursor=new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE});
            cursor.addRow(new Object[]{"print.pdf",document.length});return cursor;
        }
    }
    public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
        synchronized(Handoff.class){
            if(!valid(uri)||!"r".equals(mode)||readers>=2)throw new FileNotFoundException();
            final byte[] data=document;
            try{
                ParcelFileDescriptor[] pair=ParcelFileDescriptor.createPipe();readers++;
                new Thread(()->{
                    try(OutputStream out=new ParcelFileDescriptor.AutoCloseOutputStream(pair[1])){
                        for(int i=0;i<data.length;i+=65536){
                            synchronized(Handoff.class){if(!valid(uri))break;}
                            out.write(data,i,Math.min(65536,data.length-i));
                        }
                    }catch(IOException ignored){}finally{synchronized(Handoff.class){readers--;}}
                }).start();
                return pair[0];
            }catch(IOException e){throw new FileNotFoundException();}
        }
    }
    public Uri insert(Uri uri,ContentValues v){throw new UnsupportedOperationException();}
    public int update(Uri uri,ContentValues v,String s,String[] args){throw new UnsupportedOperationException();}
    public int delete(Uri uri,String s,String[] args){throw new UnsupportedOperationException();}
}
