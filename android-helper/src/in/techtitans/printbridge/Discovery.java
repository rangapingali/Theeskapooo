
package in.techtitans.printbridge;
import android.net.nsd.*;
import android.os.Handler;
import android.os.Looper;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Consumer;

/** Foreground DNS-SD only. Never connect to an advertised service without operator selection. */
final class Discovery implements NsdManager.DiscoveryListener {
    private final NsdManager nsd;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Consumer<List<String>> complete;
    private final Queue<NsdServiceInfo> pending=new ArrayDeque<>();
    private final Set<String> endpoints=new LinkedHashSet<>();
    private boolean stopped, resolving;
    private int found;
    Discovery(NsdManager manager, Consumer<List<String>> callback){nsd=manager;complete=callback;}
    void start(){
        try{nsd.discoverServices("_ipps._tcp.",NsdManager.PROTOCOL_DNS_SD,this);main.postDelayed(this::stop,8000);}
        catch(RuntimeException e){stop();}
    }
    void stop(){
        if(stopped)return;stopped=true;
        try{nsd.stopServiceDiscovery(this);}catch(RuntimeException ignored){}
        complete.accept(new ArrayList<>(endpoints));
    }
    public void onDiscoveryStarted(String s){}
    public void onDiscoveryStopped(String s){}
    public void onStartDiscoveryFailed(String s,int code){main.post(this::stop);}
    public void onStopDiscoveryFailed(String s,int code){}
    public void onServiceLost(NsdServiceInfo s){}
    public void onServiceFound(NsdServiceInfo s){main.post(()->{
        if(!stopped && ++found<=32){pending.add(s);next();}
    });}
    private void next(){
        if(stopped||resolving||pending.isEmpty())return;
        resolving=true;
        try{nsd.resolveService(pending.remove(),new NsdManager.ResolveListener(){
            public void onResolveFailed(NsdServiceInfo s,int code){main.post(()->{resolving=false;next();});}
            public void onServiceResolved(NsdServiceInfo s){main.post(()->{
                try{
                    byte[] txt=s.getAttributes().get("rp");
                    if(txt!=null&&txt.length<=120){
                        String path=new String(txt,StandardCharsets.US_ASCII).replaceFirst("^/","");
                        endpoints.add(Ipp.endpoint("ipps://"+s.getHost().getHostAddress()+":"+s.getPort()+"/"+path).toString());
                    }
                }catch(Exception ignored){}
                resolving=false;next();
            });}
        });}catch(RuntimeException e){resolving=false;next();}
    }
}
