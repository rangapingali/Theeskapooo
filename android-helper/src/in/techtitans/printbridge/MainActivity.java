package in.techtitans.printbridge;

import android.app.*;
import android.os.*;
import android.content.*;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.print.PrintJob;
import android.view.*;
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
    private LinearLayout box,review;
    private EditText endpoint;
    private TextView status;
    private Discovery discovery;
    private PrintJob systemJob;
    private final Map<String,String> printers=new LinkedHashMap<>();
    private int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    private TextView label(LinearLayout parent,String text,int size){
        TextView t=new TextView(this);t.setTextSize(size);t.setTextColor(0xff13264d);t.setText(text);
        t.setPadding(0,dp(8),0,dp(8));parent.addView(t);return t;
    }
    private Button button(LinearLayout parent,String text,Runnable click){
        Button b=new Button(this);b.setAllCaps(false);b.setText(text);b.setTextColor(0xff2248bf);
        b.setOnClickListener(v->click.run());parent.addView(b);return b;
    }
    private EditText field(String hint){
        EditText e=new EditText(this);e.setHint(hint);e.setSingleLine(true);e.setTextSize(16);
        e.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        e.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);box.addView(e);return e;
    }
    private void message(String s){runOnUiThread(()->{if(!isDestroyed())status.setText(s);});}
    private void run(Runnable work){
        if(!active.compareAndSet(false,true)){message("Wait for the current operation.");return;}
        worker.execute(()->{try{work.run();}finally{active.set(false);}});
    }
    public void onCreate(Bundle state){
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        prefs=getSharedPreferences("studio",MODE_PRIVATE);shop=new PairedShop(prefs);
        screen();if(state==null)handle(getIntent());else message("Session interrupted. Check the print queue before retrying.");
    }
    protected void onNewIntent(Intent intent){super.onNewIntent(intent);handle(intent);}
    private void screen(){
        ScrollView scroll=new ScrollView(this);box=new LinearLayout(this);box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(20),dp(44),dp(20),dp(50));box.setBackgroundColor(0xfff5f7fd);scroll.addView(box);setContentView(scroll);
        label(box,"THEESKAPOOO  /  Shop",24);
        status=label(box,shop.id().isEmpty()?"Pair this phone in Order desk → Print devices.":"Paired with "+shop.shop()+" · "+shop.id().substring(0,8),17);
        review=new LinearLayout(this);review.setOrientation(LinearLayout.VERTICAL);box.addView(review);
        button(box,"Open order desk",()->{
            try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(PairedShop.SITE+(shop.shop().isEmpty()?"/staff.html":"/operator.html?shop="+shop.shop()))));}
            catch(Exception e){message("Open the order desk in your browser.");}
        });
        if(!shop.id().isEmpty()){
            label(box,"Android Print uses the installed print services. For Wi-Fi Direct, connect in Android or use a compatible service. Check the destination and settings before confirming.",16);
            button(box,"Android print services",()->{try{startActivity(new Intent(android.provider.Settings.ACTION_PRINT_SETTINGS));}catch(Exception e){message("Open Settings → Printing.");}});
            label(box,"Optional secure network printers",20);
            label(box,"Register only your own printer. Direct PDF needs a trusted certificate matching the printer IP. Otherwise choose Android Print.",15);
            endpoint=field("ipps://192.168.1.15:631/ipp/print");
            button(box,"Find secure printers nearby",this::discover);
            button(box,"Test and register printer",this::test);
            reloadPrinters();
            if(!printers.isEmpty())button(box,"Forget a printer",()->{
                String[] items=printers.keySet().toArray(new String[0]);
                new AlertDialog.Builder(this).setItems(items,(d,i)->{
                    if(active.get())return;
                    prefs.edit().remove("printer:"+items[i]).apply();screen();
                }).show();
            });
        }
        label(box,"Device pairing",20);
        EditText id=field("Shop ID"),code=field("One-time pairing code");id.setText(shop.shop());
        code.setInputType(android.text.InputType.TYPE_CLASS_TEXT|android.text.InputType.TYPE_TEXT_VARIATION_PASSWORD);
        button(box,"Pair with shop",()->{
            if(systemJob!=null||discovery!=null){message("Finish printing or discovery before pairing.");return;}
            final String slug=id.getText().toString().trim(),pin=code.getText().toString().trim();
            code.setText("");
            run(()->{try{shop.pair(slug,pin);runOnUiThread(this::screen);}catch(Exception e){message("Pairing failed. Check your shop ID, connection and code.");}});
        });
    }
    void reloadPrinters(){
        printers.clear();
        for(String key:prefs.getAll().keySet())if(key.startsWith("printer:"))printers.put(key.substring(8),prefs.getString(key,""));
    }
    private void discover(){
        if(discovery!=null||active.get())return;
        message("Looking for secure IPP services for eight seconds…");
        discovery=new Discovery((NsdManager)getSystemService(NSD_SERVICE),choices->{
            discovery=null;if(isFinishing()||isDestroyed())return;
            if(choices.isEmpty()){message("No secure IPv4 printer found. Try Android Print or enter an IPPS address.");return;}
            message("Check the printer address before testing.");
            new AlertDialog.Builder(this).setTitle("Choose an address to test").setItems(choices.toArray(new String[0]),(d,i)->endpoint.setText(choices.get(i))).show();
        });discovery.start();
    }
    private void test(){
        final String raw=endpoint.getText().toString();
        run(()->{try{
            URI uri=Ipp.endpoint(raw);
            Ipp.Reply caps=Ipp.request(uri,11,Collections.emptyList(),null,0);
            Ipp.check(caps,Collections.emptyList());
            runOnUiThread(()->{
                if(isDestroyed()||isFinishing())return;
                String model=caps.summary("printer-make-and-model").replaceAll("[^a-zA-Z0-9 ._-]","").trim();
                String name=model.substring(0,Math.min(model.length(),45))+" · "+uri;
                new AlertDialog.Builder(this).setTitle("Register this destination?").setMessage(name+"\nA4 PDF · "+caps.summary("sides-supported"))
                    .setNegativeButton("Cancel",null).setPositiveButton("Register",(d,i)->{
                        prefs.edit().putString("printer:"+name,uri.toString()).apply();screen();message("Printer registered. Reopen the order to print.");
                    }).show();
            });
        }catch(Exception e){message("Secure A4 PDF could not be verified. Check Wi-Fi, IPPS address and TLS trust, or use Android Print.");}});
    }
    private void handle(Intent intent){
        Uri u=intent.getData();if(u==null)return;
        if(active.get()||systemJob!=null){message("Finish the previous operation before opening another job.");return;}
        try{
            final String ticket=intent.getStringExtra("ticket"),id=u.getQueryParameter("id"),index=u.getQueryParameter("index");
            if(!"theeskapooo".equals(u.getScheme())||!"print".equals(u.getHost())||shop.id().isEmpty()||
                !shop.shop().equals(u.getQueryParameter("shop"))||!shop.id().equals(u.getQueryParameter("device"))||
                !id.matches("[a-f0-9-]{36}")||!index.matches("[0-9]")||!ticket.matches("[a-f0-9]{64}"))throw new Exception();
            final JSONObject body=new JSONObject().put("id",id).put("index",Integer.parseInt(index));
            intent.removeExtra("ticket");intent.setData(null);review.removeAllViews();
            message("Checking shop and order…");
            run(()->{try{
                JSONObject job=new JSONObject(new String(shop.call("manifest",ticket,body),"UTF-8"));
                runOnUiThread(()->review(job,ticket,body));
            }catch(Exception e){message("Could not verify this ticket. Check connectivity, pairing and order status.");}});
        }catch(Exception e){message("Pair this phone and choose it on the correct shop’s order desk.");}
    }
    private void review(JSONObject job,String ticket,JSONObject body){
        if(isDestroyed()||isFinishing())return;
        JSONObject s=job.optJSONObject("settings");if(s==null)return;
        message("Review · "+shop.shop()+" / "+body.optString("id").substring(0,8)+" · File "+(body.optInt("index")+1));
        label(review,job.optInt("printedSides")+" printed sides · A4 · "+s.optString("orientation")+" · "+s.optString("colour")+
            "\n"+s.optString("sides")+" sided"+("double".equals(s.optString("sides"))?" · "+s.optString("duplexEdge"):"")+
            "\nCopies and layout already applied. Use 1 copy, all pages and 1 per side.",17);
        String hint=job.optString("printer");
        if(!hint.equals("system"))label(review,"Suggested destination: "+(hint.equals("canon")?"Canon G3770":hint.equals("kyocera-new")?"TASKalfa MZ3200i":"TASKalfa 3212i")+". Verify your selection.",16);
        final List<String> choices=new ArrayList<>();choices.add("Android Print / Mopria");choices.addAll(printers.keySet());choices.add("Share with a trusted printer app");
        Spinner picker=new Spinner(this);picker.setAdapter(new ArrayAdapter<>(this,android.R.layout.simple_spinner_dropdown_item,choices));review.addView(picker);
        final String paired=shop.id();
        button(review,"Print",()->{
            int i=picker.getSelectedItemPosition();
            String route=i==0?"android":i==choices.size()-1?"share":printers.get(choices.get(i));
            if(route==null||!paired.equals(shop.id()))return;
            String warning=route.equals("android")?"Choose your printer and confirm in Android.":route.equals("share")?"Only choose a trusted printer app. It may retain a copy. Confirm all settings in that app.":"Send directly to "+route+"?";
            new AlertDialog.Builder(this).setTitle(job.optBoolean("large")?"Large job · confirm "+job.optInt("printedSides")+" sides":"Confirm destination")
                .setMessage(warning).setNegativeButton("Cancel",null).setPositiveButton("Continue",(d,n)->{
                    if(!paired.equals(shop.id()))return;
                    run(()->submit(route,ticket,body,s));review.removeAllViews();
                }).show();
        });
        button(review,"Cancel before submission",()->{review.removeAllViews();message("No PDF requested. The ticket will expire.");});
    }
    private void submit(String route,String ticket,JSONObject body,JSONObject s){
        boolean claimed=false;byte[] bytes=null;
        try{
            URI uri=route.equals("android")||route.equals("share")?null:Ipp.endpoint(route);
            List<Ipp.Attribute> attrs=Ipp.settings(s.getString("sides"),s.getString("duplexEdge"),s.getString("orientation"),s.getString("colour"));
            if(uri!=null)Ipp.validate(uri,attrs);
            if(isDestroyed()||isFinishing())return;
            if(Runtime.getRuntime().maxMemory()-Runtime.getRuntime().totalMemory()+Runtime.getRuntime().freeMemory()<64L*1024*1024){message("Low memory. Close other apps or use the Windows bridge.");return;}
            message("Retrieving verified PDF…");claimed=true;
            bytes=shop.call("redeem",ticket,body);
            int pages=verify(bytes);
            if(isDestroyed()||isFinishing())throw new IOException();
            if(uri==null){
                byte[] data=bytes;bytes=null;
                runOnUiThread(()->handoff(route,data,pages,s,ticket,body));return;
            }
            Ipp.Reply result=Ipp.request(uri,2,attrs,bytes,0);int job=result.number("job-id");
            if(result.status!=0||job<1)throw new IOException();
            message("Job "+job+" accepted. Check output before marking ready.");
            report(ticket,body,"submitted",job);
            try{
                Ipp.Reply reply=Ipp.request(uri,9,Collections.emptyList(),null,job);
                int state=reply.status==0?reply.number("job-state"):-1;
                message(state==9?"Printer reports completion. Inspect the sheets.":state==7||state==8?"Cancelled or aborted. Check partial output.":"Accepted. Check printer queue and sheets. Do not resend.");
            }catch(Exception ignored){message("Accepted. Status unavailable. Inspect the queue before retrying.");}
        }catch(Exception e){
            message(claimed?"Submission unconfirmed. Inspect the queue before any manual reprint.":"Nothing sent. Check IPPS, A4, PDF, colour and duplex support or reopen using Android Print.");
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
    private void handoff(String route,byte[] data,int pages,JSONObject s,String token,JSONObject body){
        try{
            if(isDestroyed()||isFinishing())throw new Exception();
            if(route.equals("android")){
                systemJob=new SystemPrint(data,pages,s,()->{
                    message("Print dialog closed. Check Android’s print queue and output.");systemJob=null;
                }).open(this);
                if(systemJob==null)throw new Exception();
                message("Android print dialog opened. Check its queue for status.");
            }else{startActivity(Handoff.share(this,data));message("Share menu opened. Verify printing in the receiving app.");}
            worker.execute(()->report(token,body,"handoff",0));
        }catch(Exception e){Arrays.fill(data,(byte)0);message("Handoff not confirmed. Inspect the queue before retrying.");}
    }
    private void report(String ticket,JSONObject body,String state,int id){
        try{shop.call("result",ticket,body.put("state",state).put("jobId",id));}catch(Exception ignored){}
    }
    @Override protected void onDestroy(){super.onDestroy();if(discovery!=null)discovery.stop();worker.shutdown();}
}
