using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Net;
using System.Drawing;
using System.Drawing.Printing;
using System.Security.Cryptography;
using System.Management;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Linq;
using Windows.Data.Pdf;
using Windows.Storage.Streams;

// Local operator console. No listener, command interpreter, raw spool data or PDF files.
class ShopBridge {
    const string Api="https://theeskapooo.onrender.com/api/mobile-print/";
    static string shop, secret, device;
    static JavaScriptSerializer json=new JavaScriptSerializer();
    static string vault=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Theeskapooo","device.bin");
    static void Require(bool valid){if(!valid)throw new InvalidOperationException();}
    static byte[] Post(string route,string token,object body){
        var request=(HttpWebRequest)WebRequest.Create(Api+route);
        request.Method="POST";request.AllowAutoRedirect=false;request.KeepAlive=false;
        request.Timeout=90000;request.ReadWriteTimeout=90000;request.ContentType="application/json";
        request.Headers["X-Shop-Id"]=shop;
        if(route!="pair")request.Headers["X-Print-Device"]=secret;
        if(token!=null)request.Headers["Authorization"]="Bearer "+token;
        var input=Encoding.UTF8.GetBytes(json.Serialize(body));request.ContentLength=input.Length;
        using(var stream=request.GetRequestStream())stream.Write(input,0,input.Length);
        using(var res=(HttpWebResponse)request.GetResponse())
        using(var stream=res.GetResponseStream())
        using(var ms=new MemoryStream()){
            Require(res.StatusCode==HttpStatusCode.OK);
            var buf=new byte[65536];int n;
            while((n=stream.Read(buf,0,buf.Length))>0){
                Require(ms.Length+n<=(route=="redeem"?52428800:32768));ms.Write(buf,0,n);
            }
            var bytes=ms.ToArray();
            if(route=="redeem"){
                Require(res.ContentType=="application/pdf" && bytes.Length>=5 && Encoding.ASCII.GetString(bytes,0,5)=="%PDF-");
                using(var sha=SHA256.Create())Require(Convert.ToBase64String(sha.ComputeHash(bytes))==res.Headers["X-PDF-SHA256"]);
            }
            return bytes;
        }
    }
    static dynamic Call(string route,string token,object body){
        return json.DeserializeObject(Encoding.UTF8.GetString(Post(route,token,body)));
    }
    static void Pair(){
        Console.Write("Shop ID: ");shop=Console.ReadLine().Trim();
        Require(Regex.IsMatch(shop,"^[a-z][a-z0-9-]{2,39}$"));
        Console.Write("One-use pairing code (hidden): ");
        string code="";
        while(true){
            var key=Console.ReadKey(true);
            if(key.Key==ConsoleKey.Enter)break;
            if(key.Key==ConsoleKey.Backspace){if(code.Length>0)code=code.Substring(0,code.Length-1);}
            else if(code.Length<20)code+=key.KeyChar;
        }
        Console.WriteLine();Require(Regex.IsMatch(code,"^[a-f0-9]{20}$"));
        dynamic pair=Call("pair",code,new {platform="windows"});
        device=pair["device"];secret=pair["secret"];
        Directory.CreateDirectory(Path.GetDirectoryName(vault));
        File.WriteAllBytes(vault,ProtectedData.Protect(Encoding.ASCII.GetBytes(shop+" "+device+" "+secret),null,DataProtectionScope.CurrentUser));
    }
    static List<string> Printers(){
        var names=new List<string>();
        using(var query=new ManagementObjectSearcher("SELECT Name,DriverName,PortName,KeepPrintedJobs,WorkOffline,PrinterStatus FROM Win32_Printer"))
        using(var rows=query.Get()){
            foreach(ManagementObject p in rows){
                string name=(string)p["Name"],driver=(string)p["DriverName"],port=(string)p["PortName"];
                if(String.IsNullOrEmpty(port)||String.IsNullOrEmpty(driver)||String.IsNullOrEmpty(name)||
                   Regex.IsMatch(name+":"+driver+":"+port,@"PDF|OneNote|XPS|Fax|FILE:|PORTPROMPT|NUL:|\.prn|[\x00-\x1f]",RegexOptions.IgnoreCase)
                   ||p["KeepPrintedJobs"]==null||Convert.ToBoolean(p["KeepPrintedJobs"])||Convert.ToBoolean(p["WorkOffline"])||Convert.ToInt32(p["PrinterStatus"])>=6)continue;
                if(driver.IndexOf("IPP",StringComparison.OrdinalIgnoreCase)>=0)names.Insert(0,name);
                else names.Add(name);
            }
        }
        return names;
    }
    static PrintDocument Configure(string name,string colour,string sides,string orientation,string edge){
        Require(Printers().Contains(name));
        var doc=new PrintDocument();doc.DocumentName="THEESKAPOOO";doc.PrintController=new StandardPrintController();
        var p=doc.PrinterSettings;p.PrinterName=name;
        Require(p.IsValid&&p.PrinterName==name&&!p.PrintToFile);
        var a4=p.PaperSizes.Cast<PaperSize>().FirstOrDefault(x=>x.Kind==PaperKind.A4);
        Require(a4!=null&&(colour=="bw"||colour=="colour"&&p.SupportsColor));
        Require(sides=="single"||sides=="double"&&p.CanDuplex);
        bool landscape=orientation=="landscape";
        p.Copies=1;p.PrintRange=PrintRange.AllPages;
        var requested=sides=="single"?Duplex.Simplex:((edge=="left-right")!=landscape?Duplex.Vertical:Duplex.Horizontal);
        if(p.CanDuplex){p.Duplex=requested;Require(p.Duplex==requested);}
        var page=doc.DefaultPageSettings;
        page.PaperSize=a4;page.Color=colour=="colour";page.Landscape=landscape;
        Require(page.PaperSize.Kind==PaperKind.A4&&page.Color==(colour=="colour")&&page.Landscape==landscape&&p.Copies==1);
        return doc;
    }
    static void Wait(Windows.Foundation.IAsyncInfo op){
        var timer=System.Diagnostics.Stopwatch.StartNew();
        while(op.Status==Windows.Foundation.AsyncStatus.Started){
            if(timer.ElapsedMilliseconds>60000){op.Cancel();throw new TimeoutException();}
            System.Threading.Thread.Sleep(10);
        }
        Require(op.Status==Windows.Foundation.AsyncStatus.Completed);
    }
    static void Render(PdfDocument pdf,uint i,PrintPageEventArgs args){
        using(var page=pdf.GetPage(i))
        using(var raster=new InMemoryRandomAccessStream()){
            var s=page.Size;
            Require(s.Width>0&&s.Height>0&&s.Width<1200&&s.Height<1200);
            var opts=new PdfPageRenderOptions{DestinationWidth=(uint)Math.Round(s.Width*300/96),DestinationHeight=(uint)Math.Round(s.Height*300/96)};
            var render=page.RenderToStreamAsync(raster,opts);Wait(render);render.GetResults();raster.Seek(0);
            Require(raster.Size<50000000);byte[] bmp=new byte[(int)raster.Size];
            using(var reader=new DataReader(raster)){var load=reader.LoadAsync((uint)bmp.Length);Wait(load);Require(load.GetResults()==bmp.Length);reader.ReadBytes(bmp);reader.DetachStream();}
            using(var stream=new MemoryStream(bmp))
            using(var image=Image.FromStream(stream,true,true)){
                if(args==null){Require(image.Width>0&&image.Height>0);return;}
                // Graphics origin is the printable area. Fit within it without cropping.
                var bounds=args.Graphics.VisibleClipBounds;
                float scale=Math.Min(bounds.Width/image.Width,bounds.Height/image.Height);
                Require(scale>0);
                float w=image.Width*scale,h=image.Height*scale;
                args.Graphics.DrawImage(image,bounds.X+(bounds.Width-w)/2,bounds.Y+(bounds.Height-h)/2,w,h);
            }
        }
    }
    static void Print(byte[] data,PrintDocument doc){
        using(var source=new InMemoryRandomAccessStream()){
            using(var input=new DataWriter(source)){
                input.WriteBytes(data);var store=input.StoreAsync();Wait(store);Require(store.GetResults()==data.Length);input.DetachStream();source.Seek(0);
                var load=PdfDocument.LoadFromStreamAsync(source);Wait(load);var pdf=load.GetResults();
                Require(pdf.PageCount>=1&&pdf.PageCount<=2000&&!pdf.IsPasswordProtected);
                if(doc==null){for(uint j=0;j<pdf.PageCount;j++)Render(pdf,j,null);return;}
                uint i=0;
                doc.PrintPage+=(sender,e)=>{Render(pdf,i++,e);e.HasMorePages=i<pdf.PageCount;};
                doc.Print();Require(i==pdf.PageCount);
            }
        }
    }
    static string Choose(){
        var names=Printers();
        Console.WriteLine("Choose the physical printer for this session. Only use a trusted Windows driver.");
        for(int i=0;i<names.Count;i++)Console.WriteLine("{0}. {1}",i+1,names[i]);
        if(names.Count==0){Console.WriteLine("No eligible printer. Check the driver and turn off Keep printed documents.");return null;}
        Console.Write("Printer number (Enter cancels): ");
        int n;if(!Int32.TryParse(Console.ReadLine(),out n)||n<1||n>names.Count)return null;
        return names[n-1];
    }
    static void TestSheet(string printer){
        using(var doc=Configure(printer,"bw","single","portrait","left-right")){
            doc.PrintPage+=(sender,e)=>{
                e.Graphics.DrawString("THEESKAPOOO    /    Test page\n\nA4    1 copy    Black and white",SystemFonts.DefaultFont,Brushes.Black,55,55);
                e.Graphics.DrawRectangle(Pens.Black,30,30,650,900);
                e.HasMorePages=false;
            };
            doc.Print();
        }
    }
    static void Receive(string printer){
        dynamic job=Call("next",null,new {})["job"];
        if(job==null)return;
        string id=job["id"],ticket=job["ticket"];int index=job["index"];
        var request=new {id,index};
        dynamic info=Call("manifest",ticket,request),s=info["settings"];
        Require(info["automatic"]==true && info["printer"]=="system" && s["size"]=="A4");
        Require(info["printedSides"]>=1 && info["printedSides"]<=2000);
        Console.WriteLine("Receiving {0} sides / {1} / {2}",info["printedSides"],s["colour"],s["sides"]);
        using(PrintDocument doc=Configure(printer,s["colour"],s["sides"],s["orientation"],s["duplexEdge"])){
            string state="uncertain";byte[] bytes=null;
            try{
                bytes=Post("redeem",ticket,request);
                Require(Printers().Contains(printer));
                Print(bytes,doc);state="submitted";
                Console.WriteLine("Submitted to Windows. Inspect the queue and sheets before marking ready.");
            }finally{
                if(bytes!=null)Array.Clear(bytes,0,bytes.Length);
                try{Post("result",ticket,new {id,index,state});}catch{Console.WriteLine("Status upload failed. Inspect the queue. Do not resend.");}
            }
        }
    }
    static int Main(string[] args){
        try{
            if(args.Length==1&&args[0]=="--check"){
                using(var m=new MemoryStream()){
                    Console.OpenStandardInput().CopyTo(m);Print(m.ToArray(),null);
                }
                Console.WriteLine("Windows PDF rendering passed. Eligible queues: "+Printers().Count);return 0;
            }
            ServicePointManager.SecurityProtocol=SecurityProtocolType.Tls12;
            Console.WriteLine("T = print one A4 test page without signing in | Enter = shop orders");
            var first=Console.ReadLine();
            if(first==null)return 0;
            if(String.Equals(first,"T",StringComparison.OrdinalIgnoreCase)){
                string test=Choose();
                if(test!=null){
                    TestSheet(test);
                    Console.WriteLine("Sent to Windows. Inspect the page. Enter to exit.");
                    Console.ReadLine();
                }
                return 0;
            }
            if(first.Length!=0)return 0;
            if(File.Exists(vault)){
                var keys=Encoding.ASCII.GetString(ProtectedData.Unprotect(File.ReadAllBytes(vault),null,DataProtectionScope.CurrentUser)).Split(' ');
                shop=keys[0];device=keys[1];secret=keys[2];
            }else Pair();
            while(true){
                Console.WriteLine(shop+" / "+device.Substring(0,8)+"   Enter = start | P = pair again | Q = quit");
                string action=Console.ReadLine();if(action==null||action.ToUpperInvariant()=="Q")return 0;
                if(action.ToUpperInvariant()=="P"){Pair();continue;}
                if(action.Length!=0)continue;
                string printer=Choose();if(printer==null)continue;
                Console.WriteLine("T = send one test page | Enter = skip");
                if(String.Equals(Console.ReadLine(),"T",StringComparison.OrdinalIgnoreCase))TestSheet(printer);
                Console.WriteLine("Type START to allow Print taps from "+shop+" to send jobs to "+printer+" for up to 8 hours.");
                if(Console.ReadLine()!="START")continue;
                Console.WriteLine("Ready. Keep this window open. Press Q to stop after the current job.");
                var session=System.Diagnostics.Stopwatch.StartNew();
                try{
                    while(session.Elapsed.TotalHours<8){
                        if(Console.KeyAvailable && Console.ReadKey(true).Key==ConsoleKey.Q)break;
                        Receive(printer);
                        System.Threading.Thread.Sleep(5000);
                    }
                }catch{
                    Console.WriteLine("Paused. Inspect the print queue and sheets. Check connection, printer settings and pairing. Withdraw any unsent request at the desk.");
                }
            }
        }catch(Exception error){
            Console.Error.WriteLine("Setup failed ("+error.GetType().Name+"). Check the printer, driver and connection. Enter to exit.");
            if(!Console.IsInputRedirected)Console.ReadLine();
            return 1;
        }
    }
}
