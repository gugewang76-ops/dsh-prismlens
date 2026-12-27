// PrismLens adapter for Windows Prism 10.6.0 (890). Dedicated new windows only. No desktop input injection.
using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using System.Globalization;
using System.Text.RegularExpressions;
using System.Security.Cryptography;
using System.Xml;
using System.Xml.Linq;
using System.IO.Compression;
using H=System.IntPtr;
public class Plan {
 public string design,legendFont,annotationFont,spread;
 public int[] strata;
 public bool onlySignificant;
 public double? labelGap,bracketWidth;
 public int? legendSize,annotationSize;
 public string method,simple,correction,chart,scheme,title,yTitle,annotations;
 public double? yMin,yMax,yStep,widthCm;
 public string font;
 public int? fontSize,labelAngle;
 public string[] colors;
 public int[][] pairs,shown;
}
public class PrismLensLab {
 const string U="user32.dll";
 delegate bool CB(H h,H p);
 [DllImport(U)]static extern bool EnumWindows(CB cb,H p);
 [DllImport(U)]static extern bool EnumChildWindows(H h,CB cb,H p);
 [DllImport(U)]static extern int GetWindowThreadProcessId(H h,out int pid);
 [DllImport(U)]static extern H GetParent(H h);
 [DllImport(U)]static extern H GetWindow(H h,int f);
 [DllImport(U)]static extern int GetDlgCtrlID(H h);
 [DllImport(U)]static extern bool IsWindowVisible(H h);
 [DllImport(U)]static extern bool IsWindowEnabled(H h);
 [DllImport(U)]static extern bool SetProcessDPIAware();
 [DllImport(U,CharSet=CharSet.Unicode)]static extern int GetWindowText(H h,StringBuilder t,int n);
 [DllImport(U,CharSet=CharSet.Unicode)]static extern int GetClassName(H h,StringBuilder t,int n);
 [DllImport(U)]static extern bool GetWindowRect(H h,out R r);
 [DllImport(U)]static extern bool GetClientRect(H h,out R r);
 [DllImport(U)]static extern H GetMenu(H h);
 [DllImport(U)]static extern H GetSubMenu(H h,int i);
 [DllImport(U)]static extern int GetMenuItemCount(H h);
 [DllImport(U)]static extern int GetMenuItemID(H h,int i);
 [DllImport(U,CharSet=CharSet.Unicode)]static extern int GetMenuString(H h,int i,StringBuilder s,int n,int f);
 [DllImport(U,CharSet=CharSet.Unicode)]static extern bool PostMessage(H h,uint m,H w,H l);
 [DllImport(U,CharSet=CharSet.Unicode)]static extern H SendMessageTimeout(H h,uint m,H w,H l,uint flags,int time,out H value);
 [DllImport(U,CharSet=CharSet.Unicode)]static extern H SendMessageTimeout(H h,uint m,H w,StringBuilder l,uint flags,int time,out H value);
 public struct R {public int l,t,r,b;}
 static H Z=H.Zero,main;
 static Process proc;
 static string project="LensLab-"+Guid.NewGuid().ToString("N").Substring(0,10)+".prism";
 static string[] names;
 static string phase;
 static dynamic prism;
 static string dir=Environment.CurrentDirectory;
 static UTF8Encoding utf=new UTF8Encoding(false,true);
 static Encoding enc=Encoding.GetEncoding(936,EncoderFallback.ExceptionFallback,DecoderFallback.ExceptionFallback);
 static void Require(bool v,string message){if(!v)throw new InvalidOperationException(message);}
 static void Log(string message){phase=message;File.AppendAllText("progress.txt",DateTime.Now.ToString("HH:mm:ss")+"  "+message+Environment.NewLine,utf);}
 static bool Owns(H h){int p;GetWindowThreadProcessId(h,out p);return proc!=null&&!proc.HasExited&&p==proc.Id;}
 static string Title(H h){var sb=new StringBuilder(500);GetWindowText(h,sb,500);return sb.ToString();}
 static string Class(H h){var sb=new StringBuilder(256);GetClassName(h,sb,256);return sb.ToString();}
 static List<H> Windows(H parent){
   var all=new List<H>();CB k=delegate(H h,H l){if(Owns(h))all.Add(h);return true;};
   if(parent==Z)EnumWindows(k,Z);else EnumChildWindows(parent,k,Z);return all;
 }
 static bool IsLab(H h){return Owns(h)&&Class(h)=="IPMainClass10"&&Title(h).StartsWith(project,StringComparison.OrdinalIgnoreCase)&&Title(h).EndsWith("GraphPad Prism 10.6.0 (890)",StringComparison.Ordinal);}
 static void Guard(H h){
   Require(IsLab(main)&&Owns(h),"本次进程或工程名已变化，停止操作。");
   H p=h; for(int i=0;i<24&&p!=Z;i++){if(p==main)return;H up=GetParent(p);p=up!=Z?up:GetWindow(p,4);}
   throw new Exception("目标不属于本次专用窗口。");
 }
 static int Get(H h,uint m,int w=0,int l=0){Guard(h);H v;Require(SendMessageTimeout(h,m,(H)w,(H)l,2,5200,out v)!=Z,"控件未响应。");return (int)v;}
 static void Post(H h,uint m,int w=0,int l=0){
   Guard(h);Require(IsWindowEnabled(h)&&PostMessage(h,m,(H)w,(H)l),"目标禁用或调用失败。");
 }
 static string Str(H h,uint msg=13,int idx=0){
   Guard(h);var sb=new StringBuilder(1024);H v;
   Require(SendMessageTimeout(h,msg,(H)(msg==13?1024:idx),sb,2,5200,out v)!=Z,"无法读取控件。");
   return sb.ToString().Trim();
 }
 static void Until(Func<bool> ok,string error,int max=10000){
   var t=Stopwatch.StartNew(); do {if(ok())return;Thread.Sleep(75);}while(t.ElapsedMilliseconds<max);
   throw new Exception(error);
 }
 static H Dialog(string title){
   H h=Z;Until(()=>{h=Windows(Z).SingleOrDefault(w=>Class(w)=="#32770"&&IsWindowVisible(w)&&IsWindowEnabled(w)&&Title(w).StartsWith(title));return h!=Z;},"未见原生对话框 "+title,17000);
   Guard(h);Thread.Sleep(240);return h;
 }
 static H Widget(H parent,string cls,int id){
   H h=Z;Until(()=>{h=Windows(parent).SingleOrDefault(w=>Class(w)==cls&&GetDlgCtrlID(w)==id&&IsWindowVisible(w));return h!=Z;},"无法定位 "+cls+" "+id,3200);Guard(h);return h;
 }
 static H Btn(H d,int id,string contains){
   H b=Widget(d,"Button",id);
   Require(Str(b).Replace("&","").IndexOf(contains,StringComparison.OrdinalIgnoreCase)>=0,"按钮含义不符 "+id);return b;
 }
 static void ClickBtn(H d,int id,string label){Post(Btn(d,id,label),245);Thread.Sleep(145);}
 static void Check(H d,int id,string label,bool on=true){
   H b=Btn(d,id,label);if(Get(b,240)!=(on?1:0)){Post(b,245);Thread.Sleep(160);}
   Require(Get(b,240)==(on?1:0),"无法确认选项 "+label);
 }
 static void Done(H d){ClickBtn(d,1,"OK");Until(()=>!Owns(d)||!IsWindowVisible(d),"对话框未关闭 "+Title(d));Thread.Sleep(270);}
 static void Ready(){
   Guard(main);Until(()=>IsWindowEnabled(main),"Prism 主窗口仍在等候对话框。");
   Require(Windows(Z).Count(w=>IsWindowVisible(w)&&Class(w)=="IPMainClass10")==1,"该实例有其他工程。");
 }
 static string FindMenu(H m,int cmd){
   for(int i=0;i<GetMenuItemCount(m);i++){
     H sub=GetSubMenu(m,i);if(sub!=Z){var r=FindMenu(sub,cmd);if(r!=null)return r;}
     else if(GetMenuItemID(m,i)==cmd){var s=new StringBuilder(350);GetMenuString(m,i,s,350,1024);return s.ToString().Replace("&","");}
   }return null;
 }
 static void Menu(int cmd,string caption){
   Ready();H m=GetMenu(main),v;Require(SendMessageTimeout(main,278,m,Z,2,1800,out v)!=Z,"菜单无法更新。");
   Require((FindMenu(m,cmd)??"").IndexOf(caption,StringComparison.OrdinalIgnoreCase)>=0,"菜单含义变化 "+caption);
   Post(main,273,cmd);Thread.Sleep(280);
 }
 static void Choice(H box,string name,bool prefix=false){
   Require(IsWindowEnabled(box),"选择控件未启用。");
   int n=Get(box,326);
   for(int i=0;i<n&&i<650;i++){
     int len=Get(box,329,i);if(len<1||len>510)continue;
     string item=Str(box,328,i);
     if(prefix?item.StartsWith(name):item==name){
       if(Get(box,327)!=i){
         Require(Get(box,334,i)==i,"选择失败 "+name);
         Post(GetParent(box),273,GetDlgCtrlID(box)+65536,(int)box);
         Thread.Sleep(175);
       }
       Require(Str(box)==item,"未选中 "+item);return;
     }
   }throw new Exception("没有适配选项 "+name);
 }
 // Client-relative messages are addressed to one named child only, with no global cursor movement.
 static void At(H h,int x,int y){R c;GetClientRect(h,out c);Require(x>0&&y>0&&x<c.r&&y<c.b,"控件位置异常。");
   Post(h,513,1,x+(y<<16));Post(h,514,0,x+(y<<16));Thread.Sleep(220);
 }
 static void Tab(H d,string label){
   H h=Z;Until(()=>{h=Windows(d).SingleOrDefault(w=>Class(w)=="SysTabControl32"&&IsWindowVisible(w));return h!=Z;},"无法定位原生选项卡。");Guard(h);
   var children=AutomationElement.FromHandle(h).FindAll(TreeScope.Children,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.TabItem));
   var item=children.Cast<AutomationElement>().Single(e=>e.Current.Name.Trim()==label);
   R rect;GetWindowRect(h,out rect);var pos=item.Current.BoundingRectangle;
   At(h,(int)(pos.X+pos.Width/2)-rect.l,(int)(pos.Y+pos.Height/2)-rect.t);
 }
 static List<string> Rows(H h){
   return AutomationElement.FromHandle(h).FindAll(TreeScope.Children,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.DataItem)).Cast<AutomationElement>().Select(e=>e.Current.Name.Trim()).ToList();
 }
 static bool Ticked(H h,int i){return (Get(h,4140,i,61440)>>12)==2;}
 static string Pair(int[] p){return names[p[0]]+" vs. "+names[p[1]];}
 static void Off(H d,int id){
   H b=Windows(d).SingleOrDefault(w=>Class(w)=="Button"&&GetDlgCtrlID(w)==id&&IsWindowVisible(w));
   if(b!=Z&&IsWindowEnabled(b)&&Get(b,240)==1){Post(b,245);Thread.Sleep(140);Require(Get(b,240)==0,"无法关闭附加图 "+id);}
 }
 static bool Matched(string method){return new[]{"paired","logPaired","wilcoxon","rmAnova","friedman"}.Contains(method);}
 static bool grouped;
 static int observations,subjectCount;
 static string[] rows;
 static string colTitle,rowTitle;
 [DllImport(U,CharSet=CharSet.Unicode)]static extern H SendMessageTimeout(H h,uint m,H w,string l,uint flags,int time,out H value);
 static void Edit(H h,string text){
   Guard(h);H v;Require(IsWindowEnabled(h)&&SendMessageTimeout(h,12,Z,text,2,1700,out v)!=Z&&v!=Z,"无法设置输入框。");
   Thread.Sleep(95); Require(Str(h)==text,"原生输入框回读不符 "+text);
 }
 static bool Reml(Plan p){return p.design!=null&&p.design.StartsWith("mixed",StringComparison.Ordinal);}
 static bool Both(Plan p){return p.design=="rmBoth"||p.design=="mixedBoth";}
 static bool Cols(Plan p){return p.design=="rmCols"||p.design=="mixedCols";}
 static string Design(Plan p){
   if(!grouped||p.design=="ordinary")return designs[p.method];
   return "REPEATED_MEASURES_BY_"+(Both(p)?"BOTH_FACTORS":Cols(p)?"COLS":"ROWS");
 }
 static int expectedMissing;
 static void FactorParameters(Plan p){
   H d=Dialog("Parameters: Two-Way ANOVA");
   bool rm=p.design!="ordinary";
   Check(d,2481,"Each column",Cols(p)||Both(p));Check(d,2482,"Each row",rm&&!Cols(p));
   Check(d,2505,"full model");
   if(rm){
     Check(d,1819,"Geisser");
     Tab(d,"Repeated Measures");
     bool mixed=Reml(p);
     Check(d,mixed?3349:3348,mixed?"Mixed-effects":"Repeated measures ANOVA");
     if(mixed){Check(d,3325,"simpler model");Check(d,3560,"initial values");}
     Off(d,1828);
   }
   Tab(d,"Factor names");
   Edit(Widget(d,"Edit",2492),colTitle);
   Edit(Widget(d,"Edit",1355),rowTitle);
   Tab(d,"Multiple Comparisons");
   bool columns=p.simple=="columns",single=(columns?names.Length:rows.Length)==2;
   if(p.simple=="none")Choice(Widget(d,"ComboBox",1807),"No multiple comparisons");
   else if(!rm&&p.pairs.Length>0){
     Choice(Widget(d,"ComboBox",1807),"Compare cell means regardless",true);
     Check(d,2496,"preselected pairs");
     ClickBtn(d,1528,"Select");
     H box=Dialog("Select pairs of means");
     int ix=1;
     for(int h=0;h<(columns?rows.Length:names.Length);h++)foreach(var v in p.pairs)foreach(int a in v){
       int r=columns?h:a,c=columns?a:h;
       Choice(Widget(box,"ComboBox",ix++),"Row "+(r+1)+" : "+rows[r]);
       Choice(Widget(box,"ComboBox",ix++),"Column "+(char)('A'+c)+" : "+names[c]);
     }
     Done(box);
   }else{
     string label=single?"Compare each cell mean with the other cell mean in that "+(columns?"row":"column"):
        columns?"Within each row, compare columns":"Within each column, compare rows";
     Choice(Widget(d,"ComboBox",1807),label,true);
     if(!single){
       if(p.pairs.Length==0)Check(d,2494,"every other cell mean");
         else{
           int control=ControlLevel(p);
           Check(d,2495,"control cell mean");
           Choice(Widget(d,"ComboBox",2498),columns?"Group "+(char)('A'+control)+" : "+names[control]:"Row "+(control+1)+" : "+rows[control]);
         }
       Choice(Widget(d,"ComboBox",1810),"One family per "+(columns?"row":"column"),true);
     }
   }
   Tab(d,"Options");
   if(p.simple!="none"){
     Check(d,1591,"hypothesis testing");
     Choice(Widget(d,"ComboBox",1453),p.correction=="sidak"?"Šídák":p.correction=="holmSidak"?"Holm-Šídák":p.correction=="tukey"?"Tukey":"Bonferroni",true);
     Check(d,2407,"adjusted P");Check(d,2415,"Swap direction",false);
     Choice(Widget(d,"ComboBox",1807),"0.05",true);
   }
   Off(d,1117);Off(d,1828);Done(d);Ready();
   Menu(619,"Data");Until(()=>Title(main).Contains(":LabData"),"数据表尚未激活。");
 }
 static int ControlLevel(Plan p){
   int levels=p.simple=="columns"?names.Length:rows.Length;
   Require(p.pairs.Length==levels-1&&levels>2,"重复测量自选比较需要一个对照与所有其余水平。");
   return Enumerable.Range(0,levels).Single(k=>p.pairs.All(v=>v.Contains(k)));
 }
 static void FactorInput(XDocument input,Plan p){
   rows=input.Descendants().Single(k=>k.Name.LocalName=="RowTitlesColumn").Descendants().Where(k=>k.Name.LocalName=="d").Select(k=>k.Value).ToArray();
   Require(names.Length<=8&&rows.Length>=2&&rows.Length<=8&&rows.Distinct().Count()==rows.Length,"双因素水平数错误。");
   Require(new FileInfo("factor.json").Length<=4096,"因素说明过长。");
   var info=new JavaScriptSerializer().Deserialize<Dictionary<string,string>>(File.ReadAllText("factor.json",utf));
   rowTitle=info["rowTitle"];colTitle=info["colTitle"];
   Require(new[]{colTitle,rowTitle}.Concat(rows).All(k=>k.Trim()==k&&k.Length>0&&k.Length<=60&&!Regex.IsMatch(k,@"[\p{C}]")),"因素标题异常。");
   int width=(int)input.Descendants().Single(k=>k.Name.LocalName=="Table").Attribute("Replicates");
   var columns=input.Descendants().Where(k=>k.Name.LocalName=="YColumn")
     .Select(col=>col.Elements().Where(k=>k.Name.LocalName=="Subcolumn")
       .Select(k=>k.Elements().Select(a=>a.Value!="").ToArray()).ToArray()).ToArray();
   Require(width>=2&&width<=100&&columns.All(s=>s.Length==width&&s.All(a=>a.Length==rows.Length)),"重复数或行数异常。");
   for(int c=0;c<names.Length;c++)for(int r=0;r<rows.Length;r++){
     int n=columns[c].Count(slot=>slot[r]);
     Require(n>=2&&(Reml(p)||columns[c].Take(n).All(slot=>slot[r])),"每格至少需两个有效观测。");
     observations+=n;
   }
   if(p.design=="ordinary")return;
   int groups=Both(p)?1:Cols(p)?rows.Length:names.Length;
   int repeats=Both(p)?rows.Length*names.Length:Cols(p)?names.Length:rows.Length;
   for(int i=0;i<groups;i++){
     bool padding=false;int count=0;
     for(int k=0;k<width;k++){
       int n=Both(p)?columns.Sum(col=>col[k].Count(v=>v)):
          Cols(p)?columns.Count(col=>col[k][i]):columns[i][k].Count(v=>v);
       if(n==0){padding=true;continue;}
       Require(!padding&&n>=(Reml(p)?2:repeats),"受试者的槽位或重复测量次数不符。");
       count++;expectedMissing+=repeats-n;
     }
     Require(count>=2,"每个独立单元至少需要两名受试者。");
     subjectCount+=count;
   }
   Require(subjectCount*repeats==observations+expectedMissing,"配对数与有效观测数不一致。");
 }


 static void Analyze(Plan plan){
   string m=plan.method,c=plan.correction;
   bool pair=Matched(m),log=m.StartsWith("log"),rank=m=="kruskal"||m=="friedman";
   Log("原生分析 "+m+" / "+c);
   if(grouped)Menu(6045,"Two-way ANOVA");
   else if(m=="descriptive")Menu(6021,"Descriptive Statistics");
   else if(names.Length==2)Menu(6042,"T Tests");
   else Menu(6044,"One-way ANOVA");
   H d=Dialog("Analyze Data");
   H list=Widget(d,"SysListView32",2047);
   var labels=Rows(list);
   Require(labels.Count==names.Length&&Enumerable.Range(0,names.Length).All(i=>labels[i].EndsWith(names[i]))&&!IsWindowEnabled(Btn(d,2048,"Select All"))&&IsWindowEnabled(Btn(d,1808,"Deselect All")),"数据列与分析绑定不一致。");
   Done(d);
   if(grouped){FactorParameters(plan);return;}
   if(m=="descriptive"){
     d=Dialog("Parameters: Descriptive Statistics");
     Check(d,101,"Minimum");Check(d,102,"Quartiles");Check(d,103,"Mean, SD");
     Off(d,3234);
   }else if(names.Length==2){
     d=Dialog("Parameters: t tests");
     bool np=m=="mannWhitney"||m=="ks"||m=="wilcoxon";
     Check(d,pair?2454:2453,pair?"Paired":"Unpaired");
     Check(d,log?2461:np?2457:3769,log?"Lognormal":np?"Nonparametric":"Normal (Gaussian)");
     if(!pair){
       if(np)Check(d,m=="ks"?2460:2602,m=="ks"?"Kolmogorov":"Mann-Whitney");
       else if(m=="welch"||m=="logWelch")Check(d,2602,"Welch");
       else Check(d,2460,"t test");
     }
     Tab(d,"Options");Check(d,1592,"Two-tailed");
     Choice(Widget(d,"ComboBox",1807),"95%",true);
     foreach(int id in new[]{2477,2469,1157,1814,1159})Off(d,id);
   }else{
     d=Dialog("Parameters: One-Way ANOVA");
     Check(d,pair?1592:2395,pair?"Each row":"No matching");Check(d,rank?1818:1789,rank?"Nonparametric":"Normal");
     if(!rank)Check(d,pair?1819:m=="welchAnova"?2505:1820,pair?"Geisser":m=="welchAnova"?"Welch":"ordinary ANOVA");
     if(m=="rmAnova"){Tab(d,"Repeated Measures");Check(d,3348,"Repeated measures ANOVA");}
     Tab(d,"Multiple Comparisons");
     if(c=="none")Check(d,1819,"None");
     else if(c=="tukey")Check(d,1820,"every other column");
     else if(c=="dunnett"){
       Check(d,1825,"control column");Choice(Widget(d,"ComboBox",1453),"Column A : "+names[0]);
     }else{
       Check(d,1826,"preselected pairs");
       ClickBtn(d,1526,"Select");
       H pairs=Dialog("Select pairs of means");
       for(int i=0;i<plan.pairs.Length;i++){
         int[] p=plan.pairs[i];Log("选择 "+Pair(p));
         H left=Widget(pairs,"ComboBox",i*2+1);
         H right=Widget(pairs,"ComboBox",i*2+2);
         Require(Str(left)==""&&Str(right)=="","比较列表非空。");
         Choice(left,"Column "+(char)('A'+p[0])+" : "+names[p[0]]);
         Choice(right,"Column "+(char)('A'+p[1])+" : "+names[p[1]]);
       }
       Done(pairs);
     }
     Tab(d,"Options");
     if(c!="none"){
       Check(d,1591,"hypothesis testing");
       if(c!="dunn")Choice(Widget(d,"ComboBox",1453),c=="tukey"?"Tukey":c=="dunnett"?"Dunnett":c=="sidak"?"Šídák":c=="holmSidak"?"Holm-Šídák":"Bonferroni",true);
       Check(d,2407,"multiplicity adjusted");Check(d,2415,"Swap direction",false);
     }
     if(c!="none")Choice(Widget(d,"ComboBox",1807),"0.05",true);
     foreach(int id in new[]{1117,1817,1814,1828})Off(d,id);
   }
   Done(d);Ready();
   Menu(619,"Data");Until(()=>Title(main).Contains(":LabData"),"数据表尚未激活。");
 }
 static readonly Dictionary<string,int> GIcons=new Dictionary<string,int>{
   {"groupedBar",1203},{"line",1332},{"groupedDot",1209},{"groupedBarDot",15058},
   {"groupedBox",1205},{"groupedViolin",1377},{"profileRows",1215},{"profileCols",1214}
 };
 static readonly Dictionary<string,string> GLabels=new Dictionary<string,string>{
   {"groupedBar","Interleaved bars"},{"line","Superimposed symbols (at mean or median) with connecting line"},
   {"groupedDot","Interleaved scatter"},{"groupedBarDot","Interleaved scatter with bars"},
   {"groupedBox","Interleaved box && whiskers"},{"groupedViolin","Interleaved violin"},
   {"profileRows","Repeated measures. Matched values stacked in subcolumns."},
   {"profileCols","Repeated measures. Matched values spread across a row."}
 };
 static readonly Dictionary<string,string> Spread=new Dictionary<string,string>{
   {"sd","Mean with SD"},{"sem","Mean with SEM"},{"ci95","Mean with 95% CI"},{"none","Mean"}
 };
 static bool SupportsSpread(string chart){return new[]{"groupedBar","groupedDot","groupedBarDot","line","dot","bar"}.Contains(chart);}
 static void Chart(Plan p,bool first){
   string chart=p.chart;
   Log((first?"创建":"更改")+"图型 "+chart);
   if(first)Menu(657,"Graph of Existing Data");
   else {
     Ready();var change=Widget(main,"SEMultiButton",553);
     Post(GetParent(change),273,553,(int)change);
   }
   H d=Dialog(first?"Create New Graph":"Change Graph Type");
   H kind=Widget(d,"ComboBox",first?1453:10005);
   if(grouped&&Str(kind)!="Grouped")Choice(kind,"Grouped");
   Require(Str(kind)==(grouped?"Grouped":"Column"),"图类型与数据表不匹配。");
   if(first)Require(Str(Widget(d,"ComboBox",1092))=="LabData"&&Get(Btn(d,1099,"selected data sets"),240)==0&&Get(Btn(d,1101,"for each data set"),240)==0,"图与数据表没有匹配。");
   Tab(d,chart=="groupedBar"||chart=="line"?"Summary data":chart=="box"||chart=="groupedBox"||chart=="groupedViolin"?"Box and violin":"Individual values");
   int target=grouped?GIcons[chart]:chart=="box"?1179:chart=="bar"?1191:1189;
   if(grouped){
     // The Grouped gallery virtualizes off-screen icons. Navigate via its own preview arrows.
     H gallery=Widget(d,"IPScrollButtonsControlClass",10000);
     for(int k=0;k<12&&!Windows(gallery).Any(w=>Class(w)=="SEIconButtonClass"&&GetDlgCtrlID(w)==target&&IsWindowVisible(w));k++){
       int id=chart=="line"?2553:2552;
       var arrow=Widget(d,"SEMultiButton",id);
       Require(GetParent(arrow)==GetParent(gallery)&&IsWindowEnabled(arrow),"图型选择区没有可用的目标。");
       Post(GetParent(arrow),273,id,(int)arrow);Thread.Sleep(345);
     }
   }
   H icon=Widget(d,"SEIconButtonClass",target);
   R c;GetClientRect(icon,out c);At(icon,c.r/2,c.b/2);
   string label=grouped?GLabels[chart]:chart=="box"?"Box && whiskers":chart=="bar"?"Scatter plot with bar":"Scatter plot";
   Require(Str(Widget(d,"Static",1523))==label,"图型未匹配 "+label);
   string choice=chart=="box"||chart=="groupedBox"?"Min to Max. Show all points":
     chart=="groupedViolin"?"Violin plot. Show all points.":chart=="profileRows"?"Aligned":
     chart=="profileCols"?"Symbols & lines":Spread[p.spread??"sd"];
   Choice(Widget(d,"ComboBox",1809),choice);
   Log("图型确认 "+label+" / "+choice);
   Require(Get(Btn(d,3368,"default"),240)==0,"不能写入图型默认值。");
   Done(d);Ready();Thread.Sleep(360);
 }
 static int[][] GroupPairs(Plan p){
   int count=p.simple=="columns"?names.Length:rows.Length;
   var cells=new List<int[]>();
   if(p.simple=="none")return cells.ToArray();
   for(int h=0;h<(p.simple=="columns"?rows.Length:names.Length);h++)
    for(int a=0;a<count;a++)for(int b=a+1;b<count;b++){
     if(p.pairs.Length>0&&!p.pairs.Any(q=>q[0]==a&&q[1]==b))continue;
     cells.Add(p.simple=="columns"?new[]{h,a,h,b}:new[]{a,h,b,h});
    }
   return cells.ToArray();
 }
 static List<string> GroupLabels(Plan p,List<string> labels,bool shown){
   var output=new List<string>();
   foreach(var pair in GroupPairs(p)){
     int i=pair[0],j=pair[1],k=pair[2],l=pair[3];
     if(shown&&p.strata!=null&&!p.strata.Contains(p.simple=="columns"?i:j))continue;
     if(shown&&p.shown!=null&&!p.shown.Any(v=>p.simple=="columns"?v[0]==j&&v[1]==l:v[0]==i&&v[1]==k))continue;
     string a=rows[i]+":"+names[j],b=rows[k]+":"+names[l];
     // Two-level simple effects use a dash in the native list, other families use vs.
     var found=labels.Where(v=>v==a+" vs. "+b||v==b+" vs. "+a||v==a+" - "+b||v==b+" - "+a).ToArray();
     Require(found.Length==1,"Prism 图上未能唯一匹配两组 "+a+" 与 "+b);
     output.Add(found[0]);
   }
   Require(output.Distinct().Count()==output.Count,"比较标签重名，请更换因素水平名称。");
   return output;
 }
 static void Mark(Plan plan){
   Log("标注 "+plan.annotations);
   Menu(692,"Pairwise Comparisons");Thread.Sleep(820);
   if(IsWindowEnabled(main))Menu(692,"Pairwise Comparisons");
   H d=Dialog("Format Pairwise Comparisons");

   Check(d,plan.annotations=="p"?3372:3373,plan.annotations=="p"?"Numeric":"Asterisks");
   if(plan.onlySignificant){
     Check(d,1592,"Only those");
     Thread.Sleep(220);H threshold=Widget(d,"ComboBox",1453);
     if(Str(threshold)!="0.05")Choice(threshold,"0.05",true);
     Require(Str(threshold)=="0.05","图上标注阈值不符。");
     Log("仅标注校正后 P ≤ 0.05");
   }else Check(d,3374,"All selected");
   if(plan.bracketWidth.HasValue){
     double x=plan.bracketWidth.Value;
     string width=x==0.25?"1/4 pt":x==0.5?"1/2 pt":Num(x)+" pt";
     Choice(Widget(d,"ComboBox",1007),width);Log("括号线宽 "+width);
   }
   if(plan.labelGap.HasValue){
     Field(d,1358,Num(plan.labelGap.Value));Thread.Sleep(260);
     var read=Double.Parse(Str(Widget(d,"Edit",1358)),CultureInfo.InvariantCulture);
     Require(Math.Abs(read-plan.labelGap.Value)<0.0001,"括号间距未生效。");
     Log("标注间距 "+Num(read)+" cm");
   }
   Require(Get(Btn(d,1115,"default"),240)==0,"不能修改标注默认值。");
   H bracket=Widget(d,"SEIconButtonClass",3555);R r;GetClientRect(bracket,out r);At(bracket,r.r/2,r.b/2);
   if(plan.annotationFont!=null||plan.annotationSize!=null){FontPick(d,3436,new Plan{font=plan.annotationFont,fontSize=plan.annotationSize});}
   // Prism has a second, independent size control for asterisks.
   if(plan.annotations=="stars"&&plan.annotationSize.HasValue){
     H size=Widget(d,"Edit",1359);
     Require(IsWindowEnabled(size)&&Windows(d).Any(w=>Class(w)=="Static"&&IsWindowVisible(w)&&Str(w)=="Asterisks size:"),"无法确认星号大小控件。");
     Field(d,1359,plan.annotationSize.ToString());Thread.Sleep(260);
     Require(Str(size)==plan.annotationSize.ToString(),"星号字号未生效。");
     Log("星号字号 "+Str(size)+" pt");
   }
   Tab(d,"Comparisons on Graph");H list=Widget(d,"SysListView32",1790);
   var items=AutomationElement.FromHandle(list).FindAll(TreeScope.Children,new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.DataItem));
   var labels=items.Cast<AutomationElement>().Select(e=>e.Current.Name.Trim()).ToList();
   if(grouped){Log("标注列表 "+string.Join("|",labels));}
   if(!grouped&&names.Length==2&&labels.Count==1&&labels[0]==names[1]+" vs. "+names[0])labels[0]=Pair(new[]{0,1});
   var expected=grouped?GroupLabels(plan,labels,false):plan.pairs.Select(Pair).ToList();
   Require(labels.Count==expected.Count&&labels.OrderBy(t=>t).SequenceEqual(expected.OrderBy(t=>t)),"原生比较列表未与请求匹配。"+string.Join("/",labels));
   var shown=plan.annotations=="none"?new List<string>():grouped?GroupLabels(plan,labels,true):(plan.shown??plan.pairs).Select(Pair).ToList();
   for(int i=0;i<labels.Count;i++){
     bool desired=shown.Contains(labels[i]);if(Ticked(list,i)==desired)continue;
     var row=items[i];
     Guard(list);var selected=(SelectionItemPattern)row.GetCurrentPattern(SelectionItemPattern.Pattern);
     selected.Select();Thread.Sleep(100);Require(selected.Current.IsSelected,"无法选中目标比较。");
     // A space message only to the verified ListView, never to global input.
     Post(list,256,32,1);Post(list,257,32,unchecked((int)0xc0000001));Thread.Sleep(125);
     Require(Ticked(list,i)==desired,"标注未切换 "+labels[i]);
   }
   for(int i=0;i<labels.Count;i++)Require(Ticked(list,i)==shown.Contains(labels[i]),"可见组对不一致。");
   Log("可见 "+string.Join(", ",shown));Done(d);Ready();
 }
 static string[] schemes={"Prism Light","Viridis","Ocean","Flames","Black and White","Colorblind Safe"};
 static void Validate(Plan[] plans){
   Require(plans.Length==(File.Exists("base.prism")?2:1),"工程与指令轮数不匹配。");
   var input=XDocument.Load(XmlReader.Create("sim.pzfx",new XmlReaderSettings{DtdProcessing=DtdProcessing.Prohibit,XmlResolver=null,MaxCharactersInDocument=1000000}));
   var data=input.Descendants().Where(x=>x.Name.LocalName=="YColumn").ToArray();
   Require(data.Length>=2&&data.Length<=12&&input.Descendants().All(x=>new[]{"GraphPadPrismFile","TableSequence","Ref","Table","Title","YColumn","RowTitlesColumn","Subcolumn","d"}.Contains(x.Name.LocalName))&&input.Descendants().Count(x=>x.Name.LocalName=="Table")==1,"只支持一张 2–12 组的列数据表。");
   names=data.Select(x=>x.Elements().Single(t=>t.Name.LocalName=="Title").Value).ToArray();
   Require(names.Distinct(StringComparer.OrdinalIgnoreCase).Count()==names.Length&&names.All(n=>n.Trim()==n&&n.Length>0&&n.Length<=40&&!Regex.IsMatch(n,@"[\p{C}]")),"组名无效。");
   string m=plans[0].method;
   grouped=m=="twoWay";
   var sheet=input.Descendants().Single(x=>x.Name.LocalName=="Table");
   Require((string)sheet.Attribute("TableType")==(grouped?"TwoWay":"OneWay")&&(string)sheet.Attribute("YFormat")=="replicates"&&
     input.Descendants().Count(x=>x.Name.LocalName=="RowTitlesColumn")==(grouped?1:0),"数据表类型与检验方法不一致。");
   if(grouped){foreach(var p in plans)if(p.design==null)p.design="ordinary";FactorInput(input,plans[0]);}
   int rowCount=-1;
   foreach(var col in data){
     var vals=col.Descendants().Where(t=>t.Name.LocalName=="d").Select(t=>t.Value).ToArray();
     int count=0;
     foreach(string val in vals){
       if(val=="")continue;
       double x=Double.Parse(val,NumberStyles.Float,CultureInfo.InvariantCulture);
       Require(!Double.IsInfinity(x)&&!Double.IsNaN(x)&&(!m.StartsWith("log")||x>0),"数值不适用。");count++;
     }
     Require(vals.Length<=1000&&count>=(m=="descriptive"?1:2),"样本量超出限制。");
     if(Matched(m))Require(count==vals.Length&&(rowCount<0||rowCount==count),"配对缺失。");rowCount=count;
   }
   foreach(var p in plans){
     ValidateStyle(p);
     var c=p.correction;
     Require(p.method==m&&c==plans[0].correction&&p.pairs.All(v=>v.Length==2&&v[0]>=0&&v[0]<v[1]&&v[1]<(grouped&&p.simple=="rows"?rows.Length:names.Length)),"方法或组对无效。");
     if(grouped){
       Require(p.simple==plans[0].simple&&new[]{"none","columns","rows"}.Contains(p.simple)&&GIcons.ContainsKey(p.chart)&&p.design==plans[0].design&&new[]{"ordinary","rmRows","mixedRows","rmCols","mixedCols","rmBoth","mixedBoth"}.Contains(p.design),"双因素设置不符。");
       Require(p.spread==null||SupportsSpread(p.chart)&&Spread.ContainsKey(p.spread),"该图型不支持所选误差线。");
       if(p.chart=="profileCols"||p.chart=="profileRows")
         Require(p.design!="ordinary"&&(Both(p)||Cols(p)==(p.chart=="profileCols")),"只能沿真实配对方向连接同一受试者。");
       Require(p.chart!="profileRows"||p.annotations=="none","个体轨迹图请隐藏图上标注，原生检验结果仍可保留。");
       Require(p.annotations!="none"||!p.onlySignificant&&p.annotationFont==null&&!p.annotationSize.HasValue&&p.strata==null&&!p.bracketWidth.HasValue&&!p.labelGap.HasValue,"请先开启比较标注。");
       Require(p.strata==null||p.strata.Length>0&&p.strata.All(h=>h>=0&&h<(p.simple=="columns"?rows.Length:names.Length))&&p.strata.Length==p.strata.Distinct().Count(),"标注分层不适用。");
       Require(!p.bracketWidth.HasValue||new[]{0.25,0.5,1,2,3}.Contains(p.bracketWidth.Value),"括号线宽无效。");
       Require(!p.labelGap.HasValue||p.labelGap>=0&&p.labelGap<=1&&Math.Round(p.labelGap.Value,2)==p.labelGap.Value,"标注间距无效。");
       int levels=p.simple=="columns"?names.Length:rows.Length;
       if(p.pairs.Length>0){
         Require(p.simple!="none"&&levels>2&&c!="tukey"&&p.pairs.Length*(p.simple=="columns"?rows.Length:names.Length)<=60,"自选比较要求不符。");
         if(p.design!="ordinary")ControlLevel(p);
       }
       Require(p.simple=="none"?c=="none":new[]{"sidak","holmSidak","bonferroni"}.Contains(c)||levels>2&&c=="tukey","简单效应校正方法无效。");
     }
     else if(m=="descriptive")Require(c=="none"&&p.pairs.Length==0,"描述统计不能比较。");
     else if(names.Length==2)Require(new[]{"student","welch","paired","mannWhitney","wilcoxon","ks","logStudent","logPaired","logWelch"}.Contains(m)&&c=="none"&&p.pairs.Length==1,"两组分析不适用。");
     else {
       Require(new[]{"anova","rmAnova","kruskal","friedman","welchAnova"}.Contains(m),"多组分析不适用。");
       if(c=="none")Require(p.pairs.Length==0,"总体检验无组对。");
       else{
         Require(m!="welchAnova"&&p.pairs.Length>0&&((m=="kruskal"||m=="friedman")?c=="dunn":new[]{"bonferroni","sidak","holmSidak","tukey","dunnett"}.Contains(c)),"校正不适用。");
         Require(c=="tukey"?p.pairs.Length==names.Length*(names.Length-1)/2:c=="dunnett"?p.pairs.Length==names.Length-1&&p.pairs.All(v=>v[0]==0):p.pairs.Length<=20,"比较范围不符。");
       }
     }
     Func<int[],string> key=t=>t[0]+"/"+t[1];
     Require(p.pairs.Select(key).Distinct().Count()==p.pairs.Length&&p.pairs.Select(key).SequenceEqual(plans[0].pairs.Select(key)),"改图不能改变分析。");
     Require(p.shown==null||p.shown.All(t=>grouped&&p.pairs.Length==0?t.Length==2&&t[0]>=0&&t[0]<t[1]&&t[1]<(p.simple=="columns"?names.Length:rows.Length):p.pairs.Any(v=>v.SequenceEqual(t))),"标注组对未经检验。");
     Require(schemes.Contains(p.scheme)&&(grouped||new[]{"dot","bar","box"}.Contains(p.chart))&&new[]{"stars","p","none"}.Contains(p.annotations)&&(p.annotations=="none"||(grouped?p.simple!="none":p.pairs.Length>0)),"不支持的图形要求。");
     Require((p.yMin==null&&p.yMax==null&&p.yStep==null)||(p.yMin<p.yMax&&p.yStep>0&&(p.yMax-p.yMin)/p.yStep>=1&&(p.yMax-p.yMin)/p.yStep<=100),"范围或步长不合适。");
     foreach(var s in new[]{p.yTitle,p.title})Require(!String.IsNullOrWhiteSpace(s)&&s.Length<=60&&!Regex.IsMatch(s,@"[\p{C}""\\“”\u2028\u2029]")&&enc.GetString(enc.GetBytes(s))==s,"标题不可编码。");
   }
 }
 static void Script(string name,params string[] commands){
   Log("Prism 脚本 "+name);
   string path=Path.Combine(dir,name+".pzc");
   var code=string.Join("\r\n",commands)+"\r\nCloseScriptDialog\r\n";
   File.WriteAllBytes(path,enc.GetBytes(code));
   File.WriteAllText(name+"-commands.txt",code,utf);
   prism.RunCommand(path);
   Until(()=>File.Exists(name+".log")&&File.ReadAllText(name+".log").Contains("COMPLETE! No Errors."),"Prism 未确认脚本完成。");
 }
 static H Tool(int id,string title){
   Ready();var btn=Widget(main,"SEMultiButton",id);Post(GetParent(btn),273,id,(int)btn);
   var dialog=Dialog(title);Thread.Sleep(460);return dialog;
 }
 static void Field(H parent,int id,string value){
   H e=Widget(parent,"Edit",id);
   Post(GetParent(e),40,(int)e,1);Thread.Sleep(100);Edit(e,value);
   Post(GetParent(e),273,id+(512<<16),(int)e);Thread.Sleep(165);
 }
 static void FontPick(H axes,int id,Plan p){
   H btn=Btn(axes,id,"Font");
   if(!IsWindowEnabled(btn)){Require(id!=3436,"标注字体尚未启用。");return;}
   Post(btn,245);H d=Dialog("字体");
   SetDialogFont(d,id,p,"确定");
 }
 static void SetDialogFont(H d,int id,Plan p,string ok){
   var font=Widget(d,"ComboBox",1136);
   if(p.font!=null){
     string alias=p.font=="SimHei"?"黑体":p.font=="SimSun"?"宋体":p.font=="Microsoft YaHei"?"微软雅黑":p.font;
     var accepted=new[]{p.font,alias};string found=null;
     for(int i=0;i<Get(font,326);i++){
       if(Get(font,329,i)>258)continue;
       string value=Str(font,328,i);if(accepted.Contains(value)){found=value;break;}
     }
     Require(found!=null,"未找到系统字体 "+p.font);Choice(font,found);
   }
   H size=Widget(d,"ComboBox",1138);
   if(p.fontSize.HasValue){
     string num=p.fontSize.ToString();
     if(Enumerable.Range(0,Get(size,326)).Any(i=>Str(size,328,i)==num))Choice(size,num);
     else Edit(Widget(size,"Edit",1001),num);
     Require(Str(size)==num,"字号没有按计划变更。");
   }
   Log("字体 "+id+" "+Str(font)+" "+Str(size));
   ClickBtn(d,1,ok);Until(()=>!Owns(d)||!IsWindowVisible(d),"无法确认字体。");
   Thread.Sleep(265);
 }
 static void Axes(Plan p){
   var labels=grouped?rows:names;int k=labels.Length;
   bool chinese=labels.Any(t=>Regex.IsMatch(t,@"[\u2e80-\u9fff]"));
   int chars=labels.Max(t=>t.Sum(x=>x>255?2:1));
   double labelWidth=chars*0.019*(p.fontSize??11)+0.45;
   double required=(k+0.5)*labelWidth;
   double? width=p.widthCm;
   int? angle=p.labelAngle;
   if(!width.HasValue&&(chinese||required>Math.Max(5.0,k*1.4)||p.fontSize.HasValue))
     width=Math.Min(18,Math.Max(8,Math.Ceiling(required*1.12)));
   if(!angle.HasValue&&width.HasValue)angle=required>width.Value*1.55?90:required>width.Value*0.87?45:0;
   if(!width.HasValue&&!angle.HasValue&&!p.fontSize.HasValue&&p.font==null)return;

   Log("原生坐标轴 X 长度(cm) "+width+" 角度 "+angle);
   H d=Tool(551,"Format Axes");
   Tab(d,"Frame and Origin");Thread.Sleep(430);
   if(width.HasValue){
     H units=Widget(d,"Static",131);Require(Str(units)=="cm","Prism 横轴长度单位不是厘米。");
     Choice(Widget(d,"ComboBox",1455),"Custom");
     if(grouped && width.Value>=10)Field(d,1355,"1.7");
     Field(d,201,Num(width.Value));
     double read;Require(Double.TryParse(Str(Widget(d,"Edit",201)),NumberStyles.Float,CultureInfo.InvariantCulture,out read)&&Math.Abs(read-width.Value)<0.011,"图宽未正确保存。");
   }
   if(angle.HasValue){
     Tab(d,"X axis");Thread.Sleep(475);
     Choice(Widget(d,"ComboBox",123),angle==0?"Below, horizontal":angle==90?"Below, vertical":"Below, angled");
     if(angle!=0&&angle!=90)Field(d,1358,angle.ToString());
   }
   if(p.font!=null||p.fontSize.HasValue||angle.HasValue&&chinese){
     Tab(d,"Titles & Fonts");Thread.Sleep(400);

     if(p.font!=null||p.fontSize.HasValue)foreach(int id in new[]{1362,1439,1441,1363,1364})FontPick(d,id,p);
     if(chinese&&angle.HasValue)Field(d,1438,angle>0?Num(Math.Round((p.fontSize??11)*0.03,2)):"0");
   }
   Done(d);Ready();
 }
 [DllImport(U)]static extern int GetMenuState(H menu,int ix,int flags);
 static void PickColor(H parent,int id,string html){
   H btn=Widget(parent,"SECOLBTN",id);Require(IsWindowEnabled(btn),"色块已禁用。");
   Require(!Windows(Z).Any(h=>IsWindowVisible(h)&&Class(h)=="#32768"),"已有弹出菜单，请停止手动操作。");
   R r;GetClientRect(btn,out r);At(btn,r.r-9,r.b/2);
   H pop=Z;Until(()=>{pop=Windows(Z).SingleOrDefault(h=>IsWindowVisible(h)&&Class(h)=="#32768");return pop!=Z;},"未见颜色菜单。",3500);
   Guard(btn);int pid,owner;Require(GetWindowThreadProcessId(pop,out pid)==GetWindowThreadProcessId(btn,out owner)&&pid==proc.Id&&owner==proc.Id,"调色板不属于本工程。");
   H menu,temp;Require(SendMessageTimeout(pop,481,Z,Z,2,1200,out menu)!=Z&&GetMenuItemCount(menu)==189&&GetMenuItemID(menu,104)==1109,"此版调色板布局不匹配。");
   // Only the newly opened native popup belonging to this button's Prism UI thread.
   bool sent=false;
   for(int attempt=0;attempt<4&&!sent;attempt++){
     Guard(btn);
     Require(Owns(pop)&&IsWindowVisible(pop)&&SendMessageTimeout(pop,485,(H)104,Z,2,1800,out temp)!=Z,"无法选择自定义颜色。");
     if((GetMenuState(menu,104,1024)&128)!=0)sent=PostMessage(pop,256,(H)13,(H)1);
     if(!sent)Thread.Sleep(110);
   }
   if(!sent&&Owns(pop))PostMessage(pop,256,(H)27,(H)1);
   Require(sent,"未定位到更多颜色。");
   H d=Dialog("Choose Color");
   Require(Get(Btn(d,1115,"new projects"),240)==0,"不能写入其他工程的自定义颜色。");
   for(int i=0;i<3;i++)Field(d,706+i,Convert.ToInt32(html.Substring(1+i*2,2),16).ToString());
   for(int i=0;i<3;i++)Require(Int32.Parse(Str(Widget(d,"Edit",706+i)))==Convert.ToInt32(html.Substring(1+i*2,2),16),"颜色回读失败。");
   Done(d);
 }
 [DllImport(U)]static extern bool ShowWindowAsync(H h,int how);
 [DllImport(U)]static extern bool IsIconic(H h);
 [DllImport(U)]static extern bool PrintWindow(H h,H dc,int flags);
 // Look for the vertical strip of legend keys on our fitted graph, in Prism Light.
 // Require one distinct key per dataset. Never search or capture the desktop.
 static List<System.Drawing.Point> LegendKeys(H canvas){
   Guard(canvas);R r;GetClientRect(canvas,out r);
   int w=r.r,h=r.b;
   Require(w>=420&&h>=260&&w*h<19000000,"图例工作区太小或过大。");
   using(var image=new System.Drawing.Bitmap(w,h)){
     using(var g=System.Drawing.Graphics.FromImage(image)){
       var dc=g.GetHdc();try{Require(PrintWindow(canvas,dc,3),"不能读取本工程图例。");}finally{g.ReleaseHdc(dc);}
     }
     var data=image.LockBits(new System.Drawing.Rectangle(0,0,w,h),System.Drawing.Imaging.ImageLockMode.ReadOnly,System.Drawing.Imaging.PixelFormat.Format32bppArgb);
     byte[] bytes=new byte[data.Stride*h];int stride=data.Stride;
     try{Marshal.Copy(data.Scan0,bytes,0,bytes.Length);}finally{image.UnlockBits(data);}
     int[] xs=new int[w],ys=new int[h];
     Func<int,int,bool> color=(x,y)=>{
       int j=y*stride+x*4;int b=bytes[j],green=bytes[j+1],red=bytes[j+2];
       return Math.Max(b,Math.Max(green,red))-Math.Min(b,Math.Min(green,red))>48;
     };
     for(int y=4;y<h-25;y++)for(int x=w/2;x<w-25;x++)if(color(x,y))xs[x]++;
     int last=w-26;
     while(last>w/2&&xs[last]<names.Length*2)last--;
     int first=last;
     while(first>w/2&&xs[first-1]>=names.Length*2)first--;
     Log("图例色块范围 "+first+"-"+last+" / "+w+"x"+h);
     Require(last-first>=8&&last-first<210&&first>w/2,"图例不在可识别的独立区域。");
     for(int y=4;y<h-25;y++)for(int x=first;x<=last;x++)if(color(x,y))ys[y]++;
     var keys=new List<System.Drawing.Point>();
     int mark=Math.Max(3,(last-first+1)/5);
     for(int y=4;y<h-25;y++)if(ys[y]>=mark){
       int start=y;while(ys[y+1]>=mark)y++;
       if(y-start>=1)keys.Add(new System.Drawing.Point((first+last)/2,(start+y)/2));
     }
     Require(keys.Count==names.Length,"可见图例数与组数不一致 "+keys.Count);
     return keys;
   }
 }
 // Some 10.6 windows leave the font toolbar disabled on inactive graph pages.
 // Use that same legend's own Format Text dialog, without activating the desktop.
 static H LegendPopup(H canvas,H parent,out H popupMenu){
   Guard(canvas);int p;int tid=GetWindowThreadProcessId(canvas,out p);
   Require(tid!=0&&p==proc.Id,"图例画布线程不符。");
   H pop=Z,mm=Z;
   Until(()=>{
     var windows=Windows(Z).Where(w=>w!=parent&&Class(w)=="#32768"&&IsWindowVisible(w)).ToArray();
     if(windows.Length!=1)return false;
     int owner;H h=windows[0];
     if(GetWindowThreadProcessId(h,out owner)!=tid||owner!=proc.Id)return false;
     if(SendMessageTimeout(h,481,Z,Z,2,600,out mm)==Z||mm==Z||GetMenuItemCount(mm)<1)return false;
     pop=h;return true;
   },"没有找到当前图例的快捷菜单。",3500);
   popupMenu=mm;return pop;
 }
 static void PickLegendItem(H canvas,H pop,H menu,int command,string caption){
   int ix=-1;var sb=new StringBuilder(128);
   for(int j=0;j<GetMenuItemCount(menu);j++){
     sb.Length=0;GetMenuString(menu,j,sb,128,1024);
     if(GetMenuItemID(menu,j)==command&&sb.ToString()==caption){ix=j;break;}
   }
   Require(ix>=0&&(GetMenuState(menu,ix,1024)&3)==0,"图例菜单指令不可用 "+caption);
   if(command<0)Require(GetSubMenu(menu,ix)!=Z&&FindMenu(menu,23104)=="Format Text Object...","未选中图例文本。");
   H v;int a,b;
   for(int k=0;k<3;k++){
     Guard(canvas);
     Require(Owns(pop)&&Class(pop)=="#32768"&&IsWindowVisible(pop)&&GetWindowThreadProcessId(pop,out a)==GetWindowThreadProcessId(canvas,out b)&&a==proc.Id&&b==proc.Id&&SendMessageTimeout(pop,481,Z,Z,2,1000,out v)!=Z&&v==menu,"图例菜单已变化。");
     Require(SendMessageTimeout(pop,485,(H)ix,Z,2,1000,out v)!=Z,"图例菜单无响应。");
     Thread.Sleep(90);
     if((GetMenuState(menu,ix,1024)&128)!=0&&Owns(pop)&&IsWindowVisible(pop)&&PostMessage(pop,256,(H)(command<0?39:13),(H)1))return;
   }
   throw new Exception("未选择图例字体菜单。");
 }
 static void LegendDialog(H canvas,System.Drawing.Point key,Plan p){
   Ready();Guard(canvas);
   Require(!Windows(Z).Any(w=>Class(w)=="#32768"&&IsWindowVisible(w)),"请关闭当前图页的弹出菜单。");
   int pos=key.X+(key.Y<<16);Post(canvas,516,2,pos);Post(canvas,517,0,pos);
   H menu,sub,root=LegendPopup(canvas,Z,out menu);
   PickLegendItem(canvas,root,menu,-1,"Font");
   H nested=LegendPopup(canvas,root,out sub);
   PickLegendItem(canvas,nested,sub,22851,"Other Font...");
   H d=Dialog("Format Text");
   Require(Title(d)=="Format Text","不是当前图例的字体窗口。");
   SetDialogFont(d,225,new Plan{font=p.legendFont,fontSize=p.legendSize},"OK");Ready();
 }
 static void Legend(Plan p){
   if(!grouped||p.legendFont==null&&!p.legendSize.HasValue)return;
   bool restore=IsIconic(main);
   if(restore){Guard(main);ShowWindowAsync(main,4);Until(()=>!IsIconic(main),"无法显示当前图页。");Thread.Sleep(650);}
   Menu(306,"Actual Size");Thread.Sleep(650);
   Menu(303,"To Fit Graph");Thread.Sleep(900);
   var canvas=Widget(main,"IPScrollClass10",0);
   H font=Widget(main,"ComboBox",225),size=Widget(main,"ComboBox",224);
   var points=LegendKeys(canvas);
   string family=p.legendFont=="SimHei"?"黑体":p.legendFont=="SimSun"?"宋体":p.legendFont=="Microsoft YaHei"?"微软雅黑":p.legendFont;
   for(int i=points.Count-1;i>=0;i--){
     var key=points[i];
     At(canvas,key.X,key.Y);Thread.Sleep(230);
     if(!IsWindowEnabled(font)||!IsWindowEnabled(size))Thread.Sleep(420);
     if(!IsWindowEnabled(font)||!IsWindowEnabled(size)){
       Log("图例 "+(i+1)+" 使用当前图例的快捷菜单");
       LegendDialog(canvas,key,p);
       At(canvas,9,12);Thread.Sleep(165);continue;
     }
     if(family!=null&&Str(font)!=family)Choice(font,family);
     if(p.legendSize.HasValue&&Str(size)!=p.legendSize.ToString())Choice(size,p.legendSize.ToString());
     Require((family==null||Str(font)==family)&&(!p.legendSize.HasValue||Str(size)==p.legendSize.ToString()),"图例样式未生效。");
     Log("图例 "+(i+1)+" "+Str(font)+" "+Str(size));
     At(canvas,9,12);Thread.Sleep(110);
   }
   if(restore){Guard(main);ShowWindowAsync(main,7);Thread.Sleep(450);}
 }
 static void Colors(Plan p,bool arrange=true){
   bool colors=p.colors!=null&&p.colors.Any(v=>v!=null);
   if(!colors&&(!arrange||p.chart!="line"))return;
   Log("设置原生图逐列配色");
   H d=Tool(552,"Format Graph");Tab(d,"Appearance");Thread.Sleep(450);
   for(int i=0;colors&&i<names.Length;i++){
     string color=p.colors[i];if(color==null)continue;
     H list=Widget(d,"ComboBox",p.chart=="profileRows"?1310:1252);Choice(list,"LabData:"+(char)('A'+i)+":"+names[i]);
     Log("第 "+(i+1)+" 列 "+color);
     if(p.chart=="groupedBar"||p.chart=="bar"||p.chart=="groupedBarDot"||p.chart=="groupedBox"||p.chart=="groupedViolin"){
       // Column scatter-over-bar uses a separate fill control from a Grouped bar.
       PickColor(d,p.chart=="bar"||p.chart=="groupedBarDot"?1217:1216,color);
       var edge="#"+String.Join("",Enumerable.Range(0,3).Select(k=>((int)Math.Round(0.64*Convert.ToInt32(color.Substring(1+k*2,2),16))).ToString("X2")));
       PickColor(d,1203,edge);
       if(p.chart!="groupedBox"&&p.chart!="groupedViolin"&&p.spread!="none")PickColor(d,1268,edge);
       if(p.chart=="groupedBarDot"||p.chart=="groupedBox"||p.chart=="groupedViolin")PickColor(d,1243,color);
       else if(p.chart=="bar"){
         // Preserve the requested fill while keeping each observation visible over it.
         int rgb=Convert.ToInt32(color.Substring(1),16);
         int luma=299*(rgb>>16)+587*((rgb>>8)&255)+114*(rgb&255);
         PickColor(d,1243,luma<72000?"#A6ABB3":"#151B23");
       }
     }else if(p.chart=="line"){PickColor(d,1243,color);PickColor(d,1241,color);if(p.spread!="none")PickColor(d,1268,color);}else if(p.chart=="groupedDot"){PickColor(d,1243,color);if(p.spread!="none")PickColor(d,1268,color);}else if(p.chart=="profileRows"){PickColor(d,1338,color);PickColor(d,1330,color);}else if(p.chart=="profileCols"){PickColor(d,1243,color);PickColor(d,1241,color);}else PickColor(d,1243,color);
   }
   if(arrange&&p.chart=="line"){
     bool separated=p.annotations!="none";
     Log(separated?"折线各组错位显示比较括号":"折线各组使用共同横坐标");
     Tab(d,"Data Sets on Graph");Thread.Sleep(300);
     var list=Widget(d,"ListBox",1084);
     Require(Get(list,395)==names.Length,"图中数据系列数不一致。");
     for(int i=1;i<names.Length;i++){
       int length=Get(list,394,i);
       Require(length>0&&length<500&&Str(list,393,i)=="LabData:"+(char)('A'+i)+":"+names[i],"图中系列顺序不一致。");
       int itemHeight=Get(list,417,i);
       Require(itemHeight>8&&itemHeight<90&&Get(list,398)==0,"系列列表高度或起始索引不适用。");
       At(list,40,itemHeight*i+itemHeight/2);Thread.Sleep(200);
       Require(Get(list,392)==i,"图系列选择异常。");
       Check(d,separated?1052:1054,separated?"Interleaved":"Superimposed");
     }
   }
   Done(d);Ready();
 }
 static void ValidateStyle(Plan p){
   Require(p.colors==null||(p.colors.Length==names.Length&&p.colors.All(v=>v==null||Regex.IsMatch(v,@"^#[A-Fa-f0-9]{6}\z"))),"颜色应按列指定。");
   if(!grouped){
     Require(p.spread==null||SupportsSpread(p.chart)&&Spread.ContainsKey(p.spread),"列数据图的误差线不适用。");
     Require(p.legendFont==null&&!p.legendSize.HasValue&&p.strata==null,"列数据图不支持独立图例和标注分层。");
     Require(p.annotations!="none"||!p.onlySignificant&&p.annotationFont==null&&!p.annotationSize.HasValue&&!p.bracketWidth.HasValue&&!p.labelGap.HasValue,"请先启用图上标注。");
     Require(!p.bracketWidth.HasValue||new[]{0.25,0.5,1,2,3}.Contains(p.bracketWidth.Value),"括号线宽无效。");
     Require(!p.labelGap.HasValue||p.labelGap>=0&&p.labelGap<=1&&Math.Round(p.labelGap.Value,2)==p.labelGap.Value,"标注间距无效。");
   }
   {
     Require(!p.legendSize.HasValue||new[]{8,9,10,11,12,14,16,18,20,22,24}.Contains(p.legendSize.Value),"图例字号无效。");
     Require(!p.annotationSize.HasValue||(p.annotationSize>=6&&p.annotationSize<=24),"标注字号无效。");
     foreach(string f in new[]{p.legendFont,p.annotationFont})Require(f==null||new[]{"Arial","Calibri","Times New Roman","Microsoft YaHei","SimHei","SimSun"}.Contains(f),"图例或标注字体无效。");
   }
   Require(p.font==null||new[]{"Arial","Calibri","Times New Roman","Microsoft YaHei","SimHei","SimSun"}.Contains(p.font),"不支持的字体。");
   Require((!p.widthCm.HasValue||(p.widthCm>=5&&p.widthCm<=20))&&(!p.fontSize.HasValue||(p.fontSize>=6&&p.fontSize<=24))&&(!p.labelAngle.HasValue||(p.labelAngle>=0&&p.labelAngle<=90)),"图形参数超出范围。");
 }
 static string Num(double x){return x.ToString("0.###############",CultureInfo.InvariantCulture);}
 static void ConfirmCorrection(Plan p){
   Log("复核原生校正方法 "+p.correction);
   Script("review","GoTo R, 1, V1");Ready();
   bool restore=IsIconic(main);
   if(restore){Guard(main);ShowWindowAsync(main,4);Until(()=>!IsIconic(main),"无法显示当前结果页。");Thread.Sleep(650);}
   Require(Title(main).Contains("analysis of LabData")||Title(main).Contains("ANOVA of LabData"),"分析页不符。");
   H grid=Widget(main,"IPScrollClass10",0);
   R c;GetClientRect(grid,out c);Require(c.r>500&&c.b>200,"结果页过小。");
   int pos=296+(17<<16);
   Post(grid,513,1,pos);Post(grid,514,0,pos);Post(grid,515,1,pos);Post(grid,514,0,pos);
   H d=Dialog("Parameters: Two-Way ANOVA");
   Tab(d,"Options");Thread.Sleep(300);
   Check(d,1591,"hypothesis testing");
   Choice(Widget(d,"ComboBox",1453),p.correction=="sidak"?"Šídák":p.correction=="holmSidak"?"Holm-Šídák":p.correction=="tukey"?"Tukey":"Bonferroni",true);
   Check(d,2407,"adjusted P");Check(d,2415,"Swap direction",false);
   Choice(Widget(d,"ComboBox",1807),"0.05",true);
   Done(d);Ready();Thread.Sleep(600);
   if(restore){Guard(main);ShowWindowAsync(main,7);Thread.Sleep(500);}
   Script("returngraph","GoTo G 1");Ready();
 }
 static void Export(Plan p,int n){
   Ready();
   string prefix="step"+n;
   var lines=new List<string>{"GoTo G 1","SetGraphTitle \""+p.title.Replace("%","%%")+"\"","ApplyColorScheme \""+p.scheme+"\"","SetAxisTitle Y \""+p.yTitle.Replace("%","%%")+"\""};
   if(p.yMin.HasValue)lines.AddRange(new[]{"SetAxisLimits Y Bottom "+Num(p.yMin.Value),"SetAxisLimits Y Top "+Num(p.yMax.Value),"SetAxisLimits Y Interval "+Num(p.yStep.Value)});
   bool customLegend=grouped&&(p.legendSize.HasValue||p.legendFont!=null);
   if(customLegend)lines[2]="ApplyColorScheme \"Prism Light\"";
   Script("style",lines.ToArray());Ready();

   // Resolve overlapping groups before finding the individual legend keys on a line chart.
   bool earlyLayout=customLegend&&p.chart=="line";
   if(earlyLayout)Colors(new Plan{chart="line",annotations=p.annotations});
   Legend(p);
   if(customLegend&&p.scheme!="Prism Light"){Script("scheme","GoTo G 1","ApplyColorScheme \""+p.scheme+"\"");Ready();}
   Axes(p);Colors(p,!earlyLayout);
   if(grouped&&n>1&&p.simple!="none")ConfirmCorrection(p);
   lines.Clear();lines.AddRange(new[]{"GoTo G 1","ExportPNG \""+prefix+".png\"","Save"});Script(prefix,lines.ToArray());
   Ready();File.Copy(project,prefix+".prism");
   Require(File.Exists(prefix+".png"),"未能导出原生图。");
 }
 static dynamic ReadEntry(ZipArchive z,string key){
   var entry=z.GetEntry(key);Require(entry!=null&&entry.Length<16000000,"工程缺少 "+key);
   using(var f=new StreamReader(entry.Open(),utf))return new JavaScriptSerializer(){MaxJsonLength=16000000}.DeserializeObject(f.ReadToEnd());
 }
 static readonly Dictionary<string,string> designs=new Dictionary<string,string>{
   {"twoWay","ORDINARY_ANOVA"},{"descriptive","DESCRIPTIVE_STATISTICS"},{"anova","ORDINARY_ANOVA"},{"kruskal","KRUSKAL_WALLIS_TEST"},
   {"rmAnova","REPEATED_MEASURES_ANOVA"},{"friedman","FRIEDMAN_TEST"},{"welchAnova","BROWN_FORSYTHE_ANOVA"},
   {"welch","WELCH_T_TEST"},{"paired","PAIRED_T_TEST"},{"mannWhitney","MANN_WHITNEY_TEST"},{"wilcoxon","WILCOXON_TEST"},
   {"ks","KOLMOGOROV_SMIRNOV_TEST"},{"student","UNPAIRED_T_TEST"},{"logWelch","WELCH_LOG_T_TEST"},{"logStudent","UNPAIRED_LOG_T_TEST"},{"logPaired","RATIO_PAIRED_T_TEST"}
 };
 static readonly Dictionary<string,string> corrections=new Dictionary<string,string>{
   {"tukey","TUKEY"},{"dunnett","DUNNET"},{"bonferroni","BONFERRONI_DUNN"},{"sidak","BONFERRONI_SIDAK"},
   {"holmSidak","HOLM_SIDAK"},{"dunn","DUNN"}
 };
 static void CheckParameters(Plan p,string design,dynamic c){
   Require(Design(p)==design,"Prism 实际分析与请求不同。");
   if(p.method=="descriptive")return;
   if(grouped){
     if(p.design!="ordinary"){
       var rm=c["repeatedMeasures"];
       Require(rm["method"]==(Reml(p)?"REML":"GLM")&&rm["assumeSphericity"]==false&&rm["removeNonPositiveRandomEffects"]==true&&rm["useInitialValuesFromGLM"]==true,"重复测量模型类型或设定不符。");
     }
     Require(c["options"]["includeInteractionTerm"]==true&&c["factorNames"]["rowFactor"]==rowTitle&&c["factorNames"]["colFactor"]==colTitle,"缺少交互作用或因素名不符。");
   }else if(names.Length==2){
     Require(c["options"]["pValueTailType"]=="P_VALUE_TWO_TAILED"&&Convert.ToDouble(c["options"]["significanceLevel"])==0.05,"双侧或显著性水平不符。");
     return;
   }
   dynamic post=c["postTests"];
   if(p.correction=="none"){Require(post["type"]=="NO_TESTS","意外的事后比较。");return;}
   dynamic tests=post["pairwiseTests"],spec=tests["pairwiseDesign"],adj=tests["multipleComparisons"];
   Require(post["type"]=="PAIRWISE_TESTS"&&adj["type"]=="STATISTICAL"&&adj["statistical"]["test"]==corrections[p.correction]&&adj["statistical"]["report"]["adjustedPValues"]&&Convert.ToDouble(adj["statistical"]["options"]["significanceLevel"])==0.05,"原生多重比较方案或校正不符。");
   Log("比较 "+(string)adj["statistical"]["test"]+" / "+(string)spec["type"]);
   if(grouped){
     string mode=tests["meansDesignType"];
     bool ok=p.simple=="columns"?(mode.Contains("COLUMNS_WITHIN_ROWS")||mode.Contains("COLS_WITHIN_ROWS")):
       (mode.Contains("ROWS_WITHIN_COLUMNS")||mode.Contains("ROWS_WITHIN_COLS"));
     if(p.pairs.Length==0)Require(ok&&spec["type"]=="ALL_VS_ALL","简单效应比较方向或范围不符。");
     else if(p.design=="ordinary"){
       Require(mode=="COMPARE_CELLS"&&spec["type"]=="SELECTED_VS_SELECTED","原生选定单元格范围不符。");
       var ids=new List<string>();
       foreach(dynamic pair in spec["selectedPairIDList"])ids.Add(pair[0]["row"]["idx"]+","+pair[0]["col"]["idx"]+","+pair[1]["row"]["idx"]+","+pair[1]["col"]["idx"]);
       Require(ids.OrderBy(x=>x).SequenceEqual(GroupPairs(p).Select(v=>String.Join(",",v)).OrderBy(x=>x)),"指定单元格不一致。");
     }else Require(ok&&spec["type"]=="CONTROL_VS_ALL"&&spec["controlID"][p.simple=="columns"?"col":"row"]["idx"]==ControlLevel(p),"对照组未正确设置。");
     return;
   }
   if(p.correction=="tukey")Require(spec["type"]=="ALL_VS_ALL","没有比较所有组。");
   else if(p.correction=="dunnett")Require(spec["type"]=="CONTROL_VS_ALL"&&spec["controlID"]["col"]["idx"]==0,"对照列不符。");
   else{
     var expected=p.pairs.Select(v=>v[0]+","+v[1]).OrderBy(x=>x).ToArray();
     var actual=new List<string>();
     foreach(dynamic row in spec["selectedPairIDList"])actual.Add(row[0]["col"]["idx"]+","+row[1]["col"]["idx"]);
     Require(spec["type"]=="SELECTED_VS_SELECTED"&&expected.SequenceEqual(actual.OrderBy(x=>x)),"指定的比较组对未正确保存。");
   }
 }
 static void CheckFactorResult(Plan p, dynamic model){
   var data=model["dataSummary"];
   Require(data["rowCount"]==rows.Length&&data["colCount"]==names.Length&&(p.design=="ordinary"?data["pointCount"]==observations:data["matchedCount"]==subjectCount&&data["missingCount"]==expectedMissing),"原生分组维度与样本量不符。");
   foreach(var key in new[]{"rowFactor","colFactor","rowFactorVsColFactor"}){
     dynamic f=model[Reml(p)?"fixedEffects":"anovaTable"][key]["fTest"];
     Require(f["status"]=="VALID"&&Convert.ToDouble(f["pValue"]["level"])==0.05,"双因素主效应或交互作用检验无效。");
     double prob=Convert.ToDouble(f["pValue"]["value"]);
     Require(prob>=0&&prob<=1,"双因素 P 值异常。");
     Log(key+" F="+Convert.ToString(f["f"],CultureInfo.InvariantCulture)+" P="+prob.ToString("G",CultureInfo.InvariantCulture));
   }
   if(p.simple=="none")return;
   int nr=rows.Length,nc=names.Length;
   bool byRow=p.simple=="columns";
   int strata=byRow?nr:nc, levels=byRow?nc:nr;
   dynamic mc=model["multipleComparisons"];
   int families=levels==2||p.design=="ordinary"&&p.pairs.Length>0?1:strata;
   var asked=GroupPairs(p);
   Require(mc["status"]=="VALID"&&mc["familyCount"]==families&&mc["comparisonPerFamilyCount"]==asked.Length/families,"简单效应比较族数或每族比较数不符。");
   var found=new HashSet<string>();
   foreach(dynamic outer in ((Dictionary<string,object>)mc["tests"]).Values){
     foreach(dynamic inner in ((Dictionary<string,object>)outer["value"]).Values){
       dynamic t=inner["value"], a=t["sample1"]["id"], b=t["sample2"]["id"];
       int i=a["row"]["idx"],j=a["col"]["idx"],k=b["row"]["idx"],l=b["col"]["idx"];
       if(i>k||(i==k&&j>l)){int tmp=i;i=k;k=tmp;tmp=j;j=l;l=tmp;}
       double adj=Convert.ToDouble(t["pValueAdjusted"]["value"]);
       Require(t["status"]=="VALID"&&adj>=0&&adj<=1&&i>=0&&k<nr&&j>=0&&l<nc&&
         (byRow?i==k&&j<l:j==l&&i<k)&&found.Add(i+","+j+","+k+","+l),"简单效应实际组对、结果或方向不符。");
     }
   }
   Require(found.SetEquals(asked.Select(v=>String.Join(",",v))),"简单效应比较数不足。");
   Log("简单效应 "+p.simple+" / "+found.Count+" 对 / "+p.correction);
 }
 static string AnalysisDigest(ZipArchive z,string prefix){
   using(var sha=SHA256.Create()){
     var hashes=new List<string>();
     foreach(var name in new[]{"parameters.json","results.json"})using(var f=z.GetEntry(prefix+name).Open())hashes.Add(Convert.ToBase64String(sha.ComputeHash(f)));
     return String.Join("/",hashes);
   }
 }
 static string Inspect(string path,Plan p){
   using(var z=ZipFile.OpenRead(path)){
     dynamic s=ReadEntry(z,"document.json")["sheets"];
     foreach(var kind in new[]{"analyses","data","graphs"})Require(s[kind].Length==1,"工程页数不符 "+kind);
     string u=s["analyses"][0],g=s["graphs"][0],d=s["data"][0],prefix="analyses/"+u+"/";
     dynamic a=ReadEntry(z,prefix+"sheet.json"),pr=ReadEntry(z,prefix+"parameters.json"),b=ReadEntry(z,prefix+"results.json")["content"];
     string cls=pr["analysisClass"];
     string design=p.method=="descriptive"?cls:pr["content"]["experimentalDesign"];
     Log("归档 "+design+" / "+u+" / "+g);
     Require(cls==(grouped?"TWO_WAY_ANOVA":p.method=="descriptive"?"DESCRIPTIVE_STATISTICS":names.Length==2?"T_TESTS_AND_NONPARAMETRIC":"ONE_WAY_ANOVA")&&a["isCalculated"]&&b["status"]["error"]=="VALID","原生分析没有有效结果。");
     CheckParameters(p,design,pr["content"]);
     if(p.method!="descriptive"){
       var models=((Dictionary<string,object>)b).Where(k=>k.Key.EndsWith("Model")).Select(k=>(Dictionary<string,object>)k.Value).ToList();
       Require(models.Count>0&&models.All(m=>m.ContainsKey("status")&&m["status"].Equals("VALID")),"检验未成功，请检查数据变异与样本量。");
     }
     if(grouped){
       foreach(var warning in b["status"]["warning"])Log("Prism warning "+warning);
       CheckFactorResult(p,b[p.design=="ordinary"?"ordinaryAnovaModel":Reml(p)?"repeatedMeasuresRemlAnovaModel":"repeatedMeasuresGlmAnovaModel"]);
     }
     dynamic graph=ReadEntry(z,"graphs/"+g+"/sheet.json")["inputDataSets"];
     Require(a["inputSheets"][0]["uid"]==d&&a["inputDataSets"].Length==names.Length&&graph.Length==names.Length,"原生数据页关联不符。");
     for(int i=0;i<names.Length;i++)Require(a["inputDataSets"][i]["title"]==names[i]&&a["inputDataSets"][i]["uid"]==graph[i],"图与数据绑定不符。");
     return d+"/"+u+"/"+g+"/"+design+"/"+AnalysisDigest(z,prefix);
   }
 }
 // Prism re-rasterizes text when a project is reopened. Never alter either exported image.
 static void CheckPng(string path){
   if(File.ReadAllBytes(path).SequenceEqual(File.ReadAllBytes("graph.png"))){Log("重开 PNG 字节一致");return;}
   using(var a=new System.Drawing.Bitmap(path))
   using(var b=new System.Drawing.Bitmap("graph.png")){
     Require(a.Size==b.Size&&a.Width*a.Height<8000000,"重开后的图像尺寸不一致。");
     int diff=0,peak=0;
     for(int y=0;y<a.Height;y++)for(int x=0;x<a.Width;x++){
       var p=a.GetPixel(x,y);var q=b.GetPixel(x,y);if(p.ToArgb()==q.ToArgb())continue;
       diff++;
       peak=Math.Max(peak,Math.Max(Math.Abs(p.A-q.A),Math.Max(Math.Abs(p.R-q.R),Math.Max(Math.Abs(p.G-q.G),Math.Abs(p.B-q.B)))));
       Require(diff<=32&&peak<=40,"重开后的图形超出像素核验容差。");
     }
     Log("重开后不同像素数 "+diff+"，最大通道差 "+peak);
   }
 }
 static void Run(){
   Log("校验原生任务");
   Require(Encoding.Default.CodePage==936,"当前版本仅支持简体中文 Windows 代码页 936。");
   Require(!File.Exists("project.prism")&&!File.Exists("start.pzc")&&new FileInfo("plans.json").Length<16000&&new FileInfo("sim.pzfx").Length<1000000,"需要空白任务目录。");
   var json=new JavaScriptSerializer(){MaxJsonLength=16000,RecursionLimit=8};
   var plans=json.Deserialize<Plan[]>(File.ReadAllText("plans.json",utf));Validate(plans);
   Require(plans.Length<2||!plans[0].yMin.HasValue||plans[1].yMin.HasValue,"请根据数据重新估算固定纵轴。");
   Require(enc.GetString(enc.GetBytes(dir))==dir,"本机任务目录不可编码。");
   Log("启动独立 Prism.Command");
   var old=Process.GetProcessesByName("prism").Select(o=>o.Id).ToArray();
   prism=Activator.CreateInstance(Type.GetTypeFromProgID("Prism.Command",true));
   Thread.Sleep(1800);
   var fresh=Process.GetProcessesByName("prism").Where(o=>!old.Contains(o.Id)).ToArray();
   Require(fresh.Length==1,"无法确认唯一新增 Prism 进程。");proc=fresh[0];
   Log("专用进程 "+proc.Id+" / "+project);
   prism.SetPath(dir);
   bool reuse=plans.Length==2;Plan p=plans.Last();
   if(reuse){
     Log("复用已核验工程，跳过导入和分析");
     Script("start","Open \"base.prism\"","GoTo G 1","Save \""+project+"\"","OpenOutput \"version.txt\"","WVersion","CloseOutput");
   }else Script("start","Open \"sim.pzfx\"","GoTo D 1","SetSheetTitle \"LabData\"","Save \""+project+"\"","OpenOutput \"version.txt\"","WVersion","CloseOutput");
   Until(()=>{main=Windows(Z).SingleOrDefault(IsLab);return main!=Z;},"仅支持 Prism 10.6.0 (890) 新建的本次窗口。");
   Ready();

   bool preHide=reuse&&grouped&&p.chart=="profileRows"&&plans[0].annotations!="none";
   if(preHide)Mark(p);
   if(!reuse){File.Copy(project,"input-only.prism");Analyze(p);Chart(p,true);}
   // Re-confirm Grouped even for style edits. Prism 10.6 can otherwise serialize a valid correction as NO_TEST.
   else if(grouped||p.chart!=plans[0].chart||(p.spread??"sd")!=(plans[0].spread??"sd"))Chart(p,false);
   if(!preHide&&(p.annotations!="none"||reuse&&plans[0].annotations!="none"))Mark(p);
   Export(p,plans.Length);Ready();
   Script("layout","Close","Open \""+project+"\"","GoTo G 1","ExportPNG \"reopened.png\"");
   Ready();
   var lines=new List<string>{"Close","Open \""+project+"\"","GoTo D 1","ExportTable \"readback.csv\"","GoTo R, 1, V1","ExportTable \"results.csv\""};
   if(grouped?p.simple!="none":names.Length>2&&p.pairs.Length>0)lines.AddRange(new[]{"GoTo R, 1, V2","ExportTable \"comparisons.csv\""});
   lines.AddRange(new[]{"GoTo G 1","ExportPNG \"graph.png\"","Close"});
   Script("check",lines.ToArray());
   File.Copy(project,"project.prism");
   Thread.Sleep(250);QuitEmpty();
   CheckPng("reopened.png");
   string current=Inspect("project.prism",p);
   if(reuse)Require(Inspect("base.prism",p)==current,"复用后的数据页、分析页或图页标识已变化。");
   Log("重开复查通过");
 }
 static bool CanCloseEmpty(H window) {
   if(window==Z||proc==null||proc.HasExited||!Owns(window)||!IsWindowEnabled(window)||!IsWindowVisible(window)||Class(window)!="IPMainClass10"||Title(window)!="GraphPad Prism 10.6.0 (890)")return false;
   if(Windows(window).Any(h=>Class(h)=="IPDocumentClass10"))return false;
   return !Windows(Z).Any(h=>h!=window&&(Class(h)=="IPMainClass10"||IsWindowVisible(h)&&Class(h)!="SEThumbToolTipClass"&&Class(h)!="tooltips_class32"));
 }
 static void QuitEmpty(){
   if(proc==null||proc.HasExited||main==Z)return;
   for(int i=0;i<12&&!proc.HasExited;i++){
     if(CanCloseEmpty(main)){
       if(Owns(main)&&Title(main)=="GraphPad Prism 10.6.0 (890)"&&PostMessage(main,16,Z,Z)){
         Log(proc.WaitForExit(3500)?"专用空窗口已退出":"已请求关闭专用空窗口");return;
       }
     }
     Thread.Sleep(150);
   }
   if(!proc.HasExited)Log("专用窗口还有其他内容，已保留供检查。");
 }
 // Read only the registered Prism automation server and its binary
 // version. This check creates no COM object or window and reads no studies.
 static int EnvironmentCheck(){
   if(!Environment.Is64BitOperatingSystem||!Environment.UserInteractive)return 11;
   if(Encoding.Default.CodePage!=936)return 12;
   try{
     var app=Type.GetTypeFromProgID("Prism.Command",false);
     if(app==null)return 13;
     string key="HKEY_CLASSES_ROOT\\CLSID\\"+app.GUID.ToString("B")+"\\";
     string command=(string)Microsoft.Win32.Registry.GetValue(key+"LocalServer32","",null)??(string)Microsoft.Win32.Registry.GetValue(key+"LocalServer","",null);
     var m=Regex.Match((command??"").Trim(),@"^(?:""([^""]+\.exe)""|([^""]+?\.exe))(?:\s+[-/](?:Automation|Embedding))?\s*$",RegexOptions.IgnoreCase);
     if(!m.Success)return 13;
     string path=Environment.ExpandEnvironmentVariables(m.Groups[1].Success?m.Groups[1].Value:m.Groups[2].Value);
     if(!Regex.IsMatch(path,@"^[A-Za-z]:\\")||!String.Equals(Path.GetFileName(path),"prism.exe",StringComparison.OrdinalIgnoreCase)||!File.Exists(path))return 13;
     var file=FileVersionInfo.GetVersionInfo(path);
     if(file.FileMajorPart!=10||file.FileMinorPart!=6||file.FileBuildPart!=0||file.FilePrivatePart!=890)return 14;
     return 0;
   }catch{return 15;}
 }
 static int ErrorCode(Exception e){
   if(e is EncoderFallbackException||e is DecoderFallbackException||e.Message.Contains("不可编码"))return 21;
   if(e is COMException||phase=="启动独立 Prism.Command"||phase=="Prism 脚本 start")return 22;
   if(e.Message.Contains("图例"))return 23;
   if(e.Message.Contains("调色板")||e.Message.Contains("色块")||e.Message.Contains("颜色"))return 24;
   if(e.Message.Contains("原生分析")||e.Message.Contains("交互")||e.Message.Contains("简单效应")||e.Message.Contains("检验无效"))return 25;
   if(e.Message.Contains("括号")||e.Message.Contains("标注")||e.Message.Contains("比较列表"))return 26;
   if(e.Message.Contains("对话框")||e.Message.Contains("控件")||e.Message.Contains("弹出"))return 27;
   if(e.Message.Contains("重开")||e.Message.Contains("保存")||e.Message.Contains("归档"))return 28;
   return 1;
 }
 [STAThread] public static int Main(string[] args){
   int check=EnvironmentCheck();
   if(args.Length>0)return args.Length==1&&args[0]=="--check"?check:16;
   if(check!=0)return check;
   SetProcessDPIAware();
   try{Run();return 0;}
   catch(Exception e){
     File.WriteAllText("error.txt",phase+" / "+e.Message,utf);
     Console.Error.WriteLine(e);
     // Empty windows are only considered after main was bound to our own named study.
     try{if(main!=Z&&CanCloseEmpty(main))QuitEmpty();}catch{}
     return ErrorCode(e);
   }
   finally{if((object)prism!=null)try{Marshal.FinalReleaseComObject((object)prism);}catch{}}
 }
}
