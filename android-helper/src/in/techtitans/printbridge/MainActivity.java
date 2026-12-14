package in.techtitans.printbridge;

import android.app.*;
import android.os.*;
import android.content.*;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.print.PrintJob;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.net.URI;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MainActivity extends Activity {
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static final AtomicBoolean active=new AtomicBoolean();
    private PairedShop shop;
    private SharedPreferences prefs;
    private WebView web;
    private TextView status;
    private PrintJob systemJob;
    private Discovery discovery;
    private long tap=-10000, armedAt;
    private String armed="";
    private volatile boolean visible;
    private volatile int page;
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private void message(String text){
        runOnUiThread(()->{if(!isDestroyed())status.setText(text);});
    }
    private boolean busy(){return active.get()||systemJob!=null||discovery!=null;}
    private void run(Runnable work){
        if(!active.compareAndSet(false,true)){message("Finish the current job first.");return;}
        worker.execute(()->{try{work.run();}finally{active.set(false);}});
    }
    private static boolean trusted(Uri u){
        return u!=null&&"https".equals(u.getScheme())&&"theeskapooo.onrender.com".equals(u.getEncodedAuthority());
    }
    private boolean atDesk(String url){
        return url!=null&&url.equals(web.getUrl())&&trusted(Uri.parse(url))&&"/operator.html".equals(Uri.parse(url).getEncodedPath());
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        prefs=getSharedPreferences("studio",MODE_PRIVATE);
        shop=new PairedShop(prefs);
        LinearLayout root=new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xff152541);
        root.setFitsSystemWindows(true);
        LinearLayout bar=new LinearLayout(this);
        bar.setGravity(Gravity.CENTER_VERTICAL);bar.setPadding(dp(14),dp(4),dp(8),dp(4));
        status=new TextView(this);status.setTextColor(0xffffffff);status.setTextSize(15);
        bar.addView(status,new LinearLayout.LayoutParams(0,-2,1));
        Button setup=new Button(this);setup.setAllCaps(false);setup.setText("Printer setup");
        setup.setOnClickListener(v->setup());bar.addView(setup);root.addView(bar);
        web=new WebView(this);root.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setUserAgentString(settings.getUserAgentString()+" TheeskapoooShop/4");
        web.setFilterTouchesWhenObscured(true);
        web.setOnTouchListener((v,e)->{if(e.getActionMasked()==MotionEvent.ACTION_UP)tap=SystemClock.elapsedRealtime();return false;});
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest r){
                return r.isForMainFrame()&&!trusted(r.getUrl());
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){
                page++;armed="";tap=-10000;
                if(!trusted(Uri.parse(url))){view.stopLoading();return;}
                if(!busy())message("THEESKAPOOO   /   Shop");
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest req,WebResourceError error){
                if(req.isForMainFrame())message("Offline. Tap here to reload.");
            }
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail detail){
                ((ViewGroup)v.getParent()).removeView(v);v.destroy();web=null;recreate();return true;
            }
        });
        status.setOnClickListener(v->{if(!busy()&&web!=null)web.reload();});
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onJsPrompt(WebView view,String url,String key,String data,JsPromptResult result){
                if(!"THEESKAPOOO_SHOP_V4".equals(key))return false;
                try{
                    // Some WebView versions give only the frame origin for JS dialogs.
                    String top=view.getUrl();
                    if(url==null||!trusted(Uri.parse(url))||!atDesk(top)||!visible||data==null||data.length()>2048)throw new IOException();
                    result.confirm(command(new JSONObject(data),Uri.parse(top)).toString());
                }catch(Exception bad){result.confirm("{}");}
                return true;
            }
        });
        message(state==null?"THEESKAPOOO   /   Shop":"Reopened. Check any unfinished job.");
        web.loadUrl(PairedShop.SITE+"/shop-login.html");
    }
    // Commands never accept a printer address, PDF or persistent secrets from the web.
    // One physical tap arms one shop/file before asynchronous ticket creation.
    private JSONObject command(JSONObject input,Uri url)throws Exception{
        String op=input.getString("op"),slug=url.getQueryParameter("shop");
        if(slug==null)slug="kitsw";
        if(!slug.equals(input.getString("shop")))throw new IOException();
        final String current=slug;
        boolean paired=current.equals(shop.shop())&&!shop.id().isEmpty();
        JSONObject ok=new JSONObject().put("ok",true);
        if(op.equals("info"))return ok.put("device",paired?shop.id():"");
        if(busy())throw new IOException();
        final long now=SystemClock.elapsedRealtime();
        String target=current+"/"+input.optString("id")+"/"+input.optInt("index",-1);
        if(op.equals("arm")){
            if(now-tap>2000)throw new IOException();
            armed=target;armedAt=now;tap=-10000;
            return ok;
        }
        boolean match=armed.equals(target)&&now-armedAt<45000;armed="";
        if(!match)throw new IOException();
        final int origin=page;
        if(op.equals("pair")){
            final String code=input.getString("code");
            run(()->{
                try{
                    shop.pair(current,code);
                    runOnUiThread(()->{if(web!=null&&page==origin)web.reload();});
                }catch(Exception e){message("Phone not connected. Refresh and try again.");}
            });
            return ok;
        }
        final String id=input.getString("id"),ticket=input.getString("ticket");
        final int index=input.getInt("index");
        if(!op.equals("print")||!paired||!shop.id().equals(input.getString("device"))||
            !id.matches("[a-f0-9-]{36}")||index<0||index>9||!ticket.matches("[a-f0-9]{64}"))throw new IOException();
        final JSONObject body=new JSONObject().put("id",id).put("index",index);
        message("Checking order and printer…");
        run(()->submit(ticket,body,origin));
        return ok;
    }
    private String key(String part){return "route:"+shop.id()+":"+part;}
    private void setup(){
        if(busy()){message("Finish the current job first.");return;}
        String saved=prefs.getString(key("name"),"Android printing");
        AlertDialog.Builder dialog=new AlertDialog.Builder(this).setTitle("Printer setup")
            .setMessage("Current · "+saved+"\n\nUse the printer’s Wi-Fi network. Test with one A4 sheet, without a customer order.")
            .setPositiveButton("Find printers",(d,i)->discover())
            .setNegativeButton("Close",null);
        if(prefs.contains(key("uri"))||prefs.contains(key("share")))
            dialog.setNeutralButton("Forget",(d,i)->{forget();message("Android printing selected.");});
        dialog.show();
    }
    private void forget(){
        prefs.edit().remove(key("uri")).remove(key("name")).remove(key("pin")).remove(key("share")).apply();
    }
    private void discover(){
        if(busy())return;
        message("Finding Wi-Fi printers…");
        discovery=new Discovery((NsdManager)getSystemService(NSD_SERVICE),choices->{
            discovery=null;if(!visible||isFinishing()||isDestroyed())return;
            List<String> names=new ArrayList<>(choices.values());
            List<String> paths=new ArrayList<>(choices.keySet());
            names.add("Find through Android printing");
            message("Select your printer to test.");
            new AlertDialog.Builder(this).setTitle(paths.isEmpty()?"No direct printer found":"Choose your printer")
                .setItems(names.toArray(new String[0]),(d,i)->{
                    if(i==paths.size())systemTest();
                    else testDirect(paths.get(i),names.get(i));
                }).setNegativeButton("Cancel",null).show();
        });
        discovery.start();
    }
    private void systemTest(){
        if(busy())return;
        new AlertDialog.Builder(this).setTitle("Print one test page?")
            .setMessage("Choose the printer in Android. If it is missing, enable its print service or use the shop’s printer app.")
            .setPositiveButton("Test page",(d,i)->{
                try{
                    JSONObject s=new JSONObject().put("orientation","portrait").put("duplexEdge","left-right").put("colour","bw").put("sides","single");
                    systemJob=new SystemPrint(testPage(),1,s,()->{systemJob=null;message("Check the test sheet.");}).open(this);
                    if(systemJob==null)throw new IOException();
                    forget();message("Confirm in Android printing.");
                }catch(Exception e){message("Android printing unavailable. Enable a print service.");}
            }).setNegativeButton("Cancel",null)
            .setNeutralButton("Printer app",(d,i)->{
                try{
                    startActivity(Handoff.share(this,testPage()));
                    forget();prefs.edit().putBoolean(key("share"),true).putString(key("name"),"Printer app").apply();
                    message("Choose a trusted app. It may keep a copy.");
                }catch(Exception e){message("No app can open this PDF.");}
            }).show();
    }
    private byte[] testPage()throws IOException{
        android.graphics.pdf.PdfDocument pdf=new android.graphics.pdf.PdfDocument();
        try{
            android.graphics.pdf.PdfDocument.Page p=pdf.startPage(new android.graphics.pdf.PdfDocument.PageInfo.Builder(595,842,1).create());
            android.graphics.Paint ink=new android.graphics.Paint(1);
            ink.setTextSize(27);p.getCanvas().drawText("THEESKAPOOO",48,90,ink);
            ink.setTextSize(17);p.getCanvas().drawText("Printer test   /   A4   /   One page",48,130,ink);
            ink.setTextSize(12);p.getCanvas().drawText("Check that the entire border is visible.",48,158,ink);
            ink.setStyle(android.graphics.Paint.Style.STROKE);ink.setStrokeWidth(1);
            p.getCanvas().drawRect(25,25,570,817,ink);pdf.finishPage(p);
            ByteArrayOutputStream out=new ByteArrayOutputStream();pdf.writeTo(out);return out.toByteArray();
        }finally{pdf.close();}
    }
    private void testDirect(String raw,String name){
        final String owner=shop.id();
        new AlertDialog.Builder(this).setTitle("Send one A4 test page?").setMessage(name)
            .setPositiveButton("Print test",(d,i)->run(()->{
                boolean sent=false;
                try{
                    message("Checking printer…");
                    URI uri=Ipp.endpoint(raw);
                    List<Ipp.Attribute> attrs=Ipp.settings("single","left-right","portrait","bw");
                    Ipp.Reply caps=Ipp.request(uri,11,Collections.emptyList(),null,0);
                    Ipp.check(caps,attrs);
                    String pin=caps.pin;
                    Ipp.validate(uri,attrs,pin);
                    byte[] pdf=testPage();
                    if(!visible||!owner.equals(shop.id()))return;
                    sent=true;
                    Ipp.Reply result=Ipp.request(uri,2,attrs,pdf,0,pin);
                    if(result.status!=0||result.number("job-id")<1)throw new IOException();
                    runOnUiThread(()->{
                        if(!visible||isDestroyed()||!owner.equals(shop.id()))return;
                        message("Check the test page.");
                        new AlertDialog.Builder(this).setTitle("Did the test sheet print here?")
                            .setMessage(name+"\nSave only if the full page came out of your printer.")
                            .setNegativeButton("No",null).setPositiveButton("Yes, save",(a,n)->{
                                if(!owner.equals(shop.id()))return;
                                forget();
                                prefs.edit().putString(key("uri"),raw).putString(key("pin"),pin).putString(key("name"),name).apply();
                                message(owner.isEmpty()?"Test passed. Connect your shop phone to set up live printing.":"Printer saved for this shop.");
                            }).show();
                    });
                }catch(Exception e){
                    if(sent)message("Test unconfirmed. Check the printer before trying again.");
                    else runOnUiThread(()->{
                        message("Direct print unavailable. Use Android printing.");
                        if(visible&&!isDestroyed()&&web!=null)web.postDelayed(()->{if(visible)systemTest();},200);
                    });
                }
            })).setNegativeButton("Cancel",null).show();
    }
    private boolean current(int origin){return origin==page&&visible&&!isDestroyed()&&!isFinishing();}
    private void submit(String ticket,JSONObject body,int origin){
        boolean claimed=false;
        byte[] bytes=null;
        try{
            JSONObject manifest=new JSONObject(new String(shop.call("manifest",ticket,body),"UTF-8"));
            JSONObject s=manifest.getJSONObject("settings");
            if(!manifest.getBoolean("automatic")||!"A4".equals(s.getString("size"))||manifest.getInt("printedSides")<1||manifest.getInt("printedSides")>2000)throw new IOException();
            String raw=prefs.getString(key("uri"),""),pin=prefs.getString(key("pin"),"");
            URI uri=null;
            List<Ipp.Attribute> attrs=Ipp.settings(s.getString("sides"),s.getString("duplexEdge"),s.getString("orientation"),s.getString("colour"));
            if(!raw.isEmpty()&&!pin.isEmpty()){
                try{
                    URI candidate=Ipp.endpoint(raw);Ipp.validate(candidate,attrs,pin);uri=candidate;
                }catch(Exception unavailable){message("Check the printer and settings in Android.");}
            }
            if(!current(origin))return;
            Runtime rt=Runtime.getRuntime();
            if(rt.maxMemory()-rt.totalMemory()+rt.freeMemory()<64L*1024*1024){message("Low memory. Close unused apps.");return;}
            message("Preparing the order…");claimed=true;
            bytes=shop.call("redeem",ticket,body);
            int pages=verify(bytes);
            if(!current(origin))throw new IOException();
            if(uri==null){
                byte[] data=bytes;bytes=null;
                runOnUiThread(()->handoff(data,pages,s,ticket,body,origin));return;
            }
            Ipp.Reply result=Ipp.request(uri,2,attrs,bytes,0,pin);
            int job=result.number("job-id");
            if(result.status!=0||job<1)throw new IOException();
            message("Accepted. Check the sheets.");
            report(ticket,body,"submitted",job);
            try{
                Ipp.Reply reply=Ipp.request(uri,9,Collections.emptyList(),null,job,pin);
                int state=reply.status==0?reply.number("job-state"):-1;
                message(state==9?"Printer reports completion. Check the sheets.":state==7||state==8?"Stopped. Check partial output.":"Accepted. Check the queue and sheets.");
            }catch(Exception ignored){message("Accepted. Check the printer for status.");}
        }catch(Exception e){
            message(claimed?"Unconfirmed. Check the queue before reprinting.":"Nothing sent. Check your connection and the order.");
            if(claimed)report(ticket,body,"uncertain",0);
        }finally{if(bytes!=null)Arrays.fill(bytes,(byte)0);}
    }
    private int verify(byte[] pdf)throws Exception{
        // Unlink immediately. Android PdfRenderer needs a seekable descriptor.
        File file=File.createTempFile("job-",".pdf",getCacheDir());
        try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_WRITE)){
            if(!file.delete())throw new IOException();
            try(FileOutputStream out=new FileOutputStream(fd.getFileDescriptor())){
                out.write(pdf);out.getChannel().position(0);
                try(android.graphics.pdf.PdfRenderer renderer=new android.graphics.pdf.PdfRenderer(ParcelFileDescriptor.dup(fd.getFileDescriptor()))){
                    int n=renderer.getPageCount();if(n<1||n>2000)throw new IOException();return n;
                }
            }
        }finally{file.delete();}
    }
    private void handoff(byte[] data,int pages,JSONObject s,String token,JSONObject body,int origin){
        try{
            if(!current(origin))throw new IOException();
            if(prefs.getBoolean(key("share"),false)){
                startActivity(Handoff.share(this,data));
                message("Confirm in your trusted printer app.");
            }else{
                systemJob=new SystemPrint(data,pages,s,()->{
                    message("Dialog closed. Check Android’s queue and the sheets.");systemJob=null;
                }).open(this);
                if(systemJob==null)throw new IOException();
                message("Check the destination and confirm in Android.");
            }
            worker.execute(()->report(token,body,"handoff",0));
        }catch(Exception e){Arrays.fill(data,(byte)0);message("Handoff unconfirmed. Inspect the queue.");}
    }
    private void report(String ticket,JSONObject body,String state,int id){
        try{shop.call("result",ticket,body.put("state",state).put("jobId",id));}catch(Exception ignored){}
        runOnUiThread(()->{if(web!=null&&!isDestroyed()&&atDesk(web.getUrl()))web.evaluateJavascript("window.dispatchEvent(new Event('print-update'))",null);});
    }
    @Override protected void onResume(){super.onResume();visible=true;}
    @Override protected void onPause(){visible=false;super.onPause();}
    @Override public void onBackPressed(){if(web!=null&&web.canGoBack())web.goBack();else super.onBackPressed();}
    @Override protected void onDestroy(){
        visible=false;page++;
        if(discovery!=null)discovery.stop();
        if(web!=null){((ViewGroup)web.getParent()).removeView(web);web.destroy();web=null;}
        worker.shutdown();super.onDestroy();
    }
}
