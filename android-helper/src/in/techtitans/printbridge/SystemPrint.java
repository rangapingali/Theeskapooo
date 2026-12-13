
package in.techtitans.printbridge;

import android.app.Activity;
import android.os.*;
import android.print.*;
import java.io.*;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** Android owns discovery, driver compatibility, printer choice, preview and confirmation. */
final class SystemPrint extends PrintDocumentAdapter {
    private final ExecutorService writer=Executors.newSingleThreadExecutor();
    private final byte[] bytes;
    private final int pages;
    private final Runnable finished;
    private final PrintAttributes initial;
    SystemPrint(byte[] pdf,int count,JSONObject s,Runnable done) throws Exception {
        bytes=pdf;pages=count;finished=done;
        boolean landscape="landscape".equals(s.getString("orientation"));
        boolean longEdge="left-right".equals(s.getString("duplexEdge"))!=landscape;
        initial=new PrintAttributes.Builder()
            .setMediaSize(landscape ? PrintAttributes.MediaSize.ISO_A4.asLandscape() : PrintAttributes.MediaSize.ISO_A4)
            .setColorMode("colour".equals(s.getString("colour")) ? PrintAttributes.COLOR_MODE_COLOR : PrintAttributes.COLOR_MODE_MONOCHROME)
            .setDuplexMode(!"double".equals(s.getString("sides")) ? PrintAttributes.DUPLEX_MODE_NONE :
                longEdge ? PrintAttributes.DUPLEX_MODE_LONG_EDGE : PrintAttributes.DUPLEX_MODE_SHORT_EDGE).build();
    }
    PrintJob open(Activity activity) {
        PrintManager pm=(PrintManager)activity.getSystemService(Activity.PRINT_SERVICE);
        if(pm==null)throw new IllegalStateException();
        return pm.print("THEESKAPOOO",this,initial);
    }
    @Override public void onLayout(PrintAttributes old, PrintAttributes next,CancellationSignal signal,LayoutResultCallback result,Bundle extras){
        if(signal.isCanceled()){result.onLayoutCancelled();return;}
        // The PDF already contains the ordered range, layout, orientation and copies.
        result.onLayoutFinished(new PrintDocumentInfo.Builder("print.pdf").setPageCount(pages)
            .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(),false);
    }
    @Override public void onWrite(PageRange[] ranges, ParcelFileDescriptor target,CancellationSignal signal,WriteResultCallback result){
        writer.execute(()->{
            try(OutputStream out=new ParcelFileDescriptor.AutoCloseOutputStream(target)){
                for(int i=0;i<bytes.length && !signal.isCanceled();i+=65536)
                    out.write(bytes,i,Math.min(65536,bytes.length-i));
            }catch(IOException error){if(signal.isCanceled())result.onWriteCancelled();else result.onWriteFailed("Print service could not read the PDF.");return;}
            if(signal.isCanceled())result.onWriteCancelled();
            else result.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
        });
    }
    @Override public void onFinish(){
        writer.execute(()->Arrays.fill(bytes,(byte)0));writer.shutdown();finished.run();
    }
}
