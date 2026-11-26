export type NativeReplayLabels={step:string;instructions:string};

export const nativeReplayLabels:NativeReplayLabels={
  step:'步骤 {0} / {1}',
  instructions:'Z / X · LB / RB 步进，支持长按 · 拖动进度条跳转 · Esc 退出',
};

// The overlay follows the verified replay window without taking keyboard focus.
// Both the overlay and the game use the game thread's confirmed step counter.
export const nativeReplayControls=String.raw`
using System;
using System.Diagnostics;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public static class ReplayControls {
 const int CommandOffset=0, TotalOffset=4, TargetOffset=8, CursorOffset=12;
 [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(int rights, bool inherit, int id);
 [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
 [DllImport("kernel32.dll")] static extern bool ReadProcessMemory(IntPtr handle, IntPtr address, byte[] buffer, UIntPtr length, out UIntPtr read);
 [DllImport("kernel32.dll")] static extern bool WriteProcessMemory(IntPtr handle, IntPtr address, byte[] buffer, UIntPtr length, out UIntPtr written);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int vk);
 [DllImport("user32.dll")] static extern bool PostMessage(IntPtr window, uint message, IntPtr w, IntPtr l);
 [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Rect rect);
 [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr window, ref NativePoint point);
 [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);
 [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
 [DllImport("xinput1_4.dll")] static extern uint XInputGetState(uint user, out XInputState state);
 [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
 [StructLayout(LayoutKind.Sequential)] struct NativePoint { public int X, Y; }
 [StructLayout(LayoutKind.Sequential)] struct XInputState {
  public uint Packet; public ushort Buttons; public byte LeftTrigger, RightTrigger;
  public short LeftX, LeftY, RightX, RightY;
 }
 sealed class ReplayWindow : IWin32Window {
  public IntPtr Handle { get; private set; }
  public ReplayWindow(IntPtr window) { Handle=window; }
 }
 sealed class Timeline : Form {
  readonly int total;
  readonly string stepFormat, instructions;
  int step=-1, target=-1;
  bool dragging;
  public event Action<int> Seek;
  public Timeline(int total, string stepFormat, string instructions) {
   this.total=total;
   this.stepFormat=stepFormat;
   this.instructions=instructions;
   ShowInTaskbar=false;
   TopMost=true;
   FormBorderStyle=FormBorderStyle.None;
   StartPosition=FormStartPosition.Manual;
   BackColor=Color.FromArgb(19,32,45);
   ForeColor=Color.FromArgb(236,243,249);
   DoubleBuffered=true;
   ResizeRedraw=true;
   Text=string.Format(stepFormat,0,total);
   AccessibleName=Text;
  }
  protected override bool ShowWithoutActivation { get { return true; } }
  protected override CreateParams CreateParams {
   get { var p=base.CreateParams; p.ExStyle|=0x08000080; return p; }
  }
  protected override void WndProc(ref Message message) {
   if(message.Msg==0x21) { message.Result=(IntPtr)3; return; }
   base.WndProc(ref message);
  }
  Rectangle Rail {
   get {
    int margin=Math.Max(16,Height/5);
    return new Rectangle(margin,Height*5/8,Math.Max(1,Width-2*margin),Math.Max(4,Height/11));
   }
  }
  public void UpdateStep(int value, int desired) {
   if(step==value&&target==desired)return;
   step=value; target=desired;
   Text=string.Format(stepFormat,step,total);
   AccessibleName=Text;
   Invalidate();
  }
  public void CancelDrag() { dragging=false; Capture=false; }
  protected override void OnPaint(PaintEventArgs args) {
   var g=args.Graphics;
   var rail=Rail;
   int centerY=rail.Top+rail.Height/2;
   int at=rail.Left+(int)Math.Round(rail.Width*(double)Math.Max(0,step)/total);
   int knob=Math.Max(6,Height/10);
   var header=new Rectangle(rail.Left,0,rail.Width,rail.Top-Math.Max(4,Height/11));
   const TextFormatFlags label=TextFormatFlags.Left|TextFormatFlags.VerticalCenter|TextFormatFlags.SingleLine|TextFormatFlags.NoPadding;
   string count=string.Format(stepFormat,Math.Max(0,step),total);
   TextRenderer.DrawText(g,count,Font,header,ForeColor,label);
   int left=header.Left+TextRenderer.MeasureText(g,count,Font,Size.Empty,TextFormatFlags.NoPadding).Width+14;
   if(left<header.Right)TextRenderer.DrawText(g,instructions,Font,new Rectangle(left,0,header.Right-left,header.Height),
      Color.FromArgb(176,194,209),label|TextFormatFlags.Right|TextFormatFlags.EndEllipsis);
   using(var track=new SolidBrush(Color.FromArgb(63,81,98)))
   using(var fill=new SolidBrush(Color.FromArgb(125,216,193)))
   using(var pending=new Pen(Color.FromArgb(240,194,103),2)) {
    g.FillRectangle(track,rail);
    g.FillRectangle(fill,rail.Left,rail.Top,at-rail.Left,rail.Height);
    g.FillEllipse(fill,at-knob,centerY-knob,2*knob,2*knob);
    if(target>=0&&step!=target) {
     int mark=rail.Left+(int)Math.Round(rail.Width*(double)target/total);
     g.DrawLine(pending,mark,centerY-knob,mark,centerY+knob);
    }
   }
  }
  protected override void OnMouseDown(MouseEventArgs e) {
   base.OnMouseDown(e);
   if(e.Button!=MouseButtons.Left||e.Y<Height/2)return;
   dragging=true; Capture=true; SeekTo(e.X);
  }
  protected override void OnMouseMove(MouseEventArgs e) {
   base.OnMouseMove(e);
   Cursor=e.Y>=Height/2||dragging?Cursors.Hand:Cursors.Default;
   if(dragging)SeekTo(e.X);
  }
  protected override void OnMouseUp(MouseEventArgs e) {
   base.OnMouseUp(e);
   if(!dragging||e.Button!=MouseButtons.Left)return;
   SeekTo(e.X); CancelDrag();
  }
  protected override void OnMouseCaptureChanged(EventArgs e) {
   base.OnMouseCaptureChanged(e);
   if(!Capture)dragging=false;
  }
  void SeekTo(int x) {
   var rail=Rail;
   int next=Math.Max(0,Math.Min(total,(int)Math.Round((x-rail.Left)*(double)total/rail.Width)));
   if(Seek!=null)Seek(next);
  }
 }

 sealed class RepeatInput {
  int previousDirection;
  long nextAt;
  public void Reset() { previousDirection=0; nextAt=0; }
  public bool Advance(int direction,long now) {
   if(direction!=previousDirection) {
    previousDirection=direction;
    nextAt=now+300;
    return direction!=0;
   }
   if(direction==0||now<nextAt)return false;
   nextAt=now+85;
   return true;
  }
 }

 static int? Read(IntPtr handle, IntPtr address, int offset, byte[] value) {
  UIntPtr bytes;
  return ReadProcessMemory(handle,IntPtr.Add(address,offset),value,(UIntPtr)4,out bytes)&&bytes.ToUInt32()==4
   ? (int?)BitConverter.ToInt32(value,0) : null;
 }
 static bool Write(IntPtr handle, IntPtr address, int offset, int value) {
  UIntPtr bytes;
  return WriteProcessMemory(handle,IntPtr.Add(address,offset),BitConverter.GetBytes(value),(UIntPtr)4,out bytes)&&bytes.ToUInt32()==4;
 }
 static Rectangle TimelineBounds(IntPtr window) {
  Rect area; var origin=new NativePoint();
  if(!GetClientRect(window,out area)||!ClientToScreen(window,ref origin))return Rectangle.Empty;
  if(area.Right<280||area.Bottom<180)return Rectangle.Empty;
  float scale=Math.Max(96,GetDpiForWindow(window))/96f;
  int margin=(int)(18*scale),height=(int)(62*scale);
  int width=Math.Min((int)(680*scale),area.Right-2*margin);
  return new Rectangle(origin.X+(area.Right-width)/2,origin.Y+area.Bottom-height-margin,width,height);
 }
 public static void Run(int id, string executable, int steps, int mailbox, string stepFormat, string instructions) {
  using(var game=Process.GetProcessById(id)) {
   if(!String.Equals(game.MainModule.FileName,executable,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException();
   var address=IntPtr.Add(game.MainModule.BaseAddress,mailbox);
   var handle=OpenProcess(0x438,false,id);
   if(handle==IntPtr.Zero)throw new InvalidOperationException();
   try {
    SetThreadDpiAwarenessContext((IntPtr)(-4));
    Application.EnableVisualStyles();
    using(var overlay=new Timeline(steps,stepFormat,instructions))
    using(var timer=new Timer()) {
     if(!Write(handle,address,TotalOffset,steps))throw new InvalidOperationException();
     var watch=Stopwatch.StartNew();
     var repeat=new RepeatInput();
     byte[] buffer=new byte[4];
     bool wasActive=false, oldEsc=false, controller=true, initializeInput=true;
     int requested=-1;
     IntPtr owner=IntPtr.Zero;
     overlay.Seek+=desired=>{
      if(requested==desired)return;
      if(Write(handle,address,TargetOffset,desired+1))requested=desired;
     };
     timer.Interval=15;
     timer.Tick+=(sender,e)=>{
      if(game.HasExited) { Application.ExitThread(); return; }
      game.Refresh();
      var window=game.MainWindowHandle;
      bool active=window!=IntPtr.Zero&&GetForegroundWindow()==window;
      if(!active) {
       if(wasActive) {
        overlay.CancelDrag(); overlay.Hide();
        Write(handle,address,TargetOffset,0); requested=-1;
        repeat.Reset(); initializeInput=true; oldEsc=false;
       }
       wasActive=false;
       return;
      }
      wasActive=true;
      int cursor=Read(handle,address,CursorOffset,buffer).GetValueOrDefault();
      if(cursor<1||cursor>steps+1) { if(overlay.Visible)overlay.Hide();return; }
      int step=cursor-1;
      bool back=GetAsyncKeyState(0x5a)<0,next=GetAsyncKeyState(0x58)<0,esc=GetAsyncKeyState(0x1b)<0;
      if(controller) {
       try {
        for(uint index=0;index<4;index++) {
         XInputState state;
         if(XInputGetState(index,out state)!=0)continue;
         back|=(state.Buttons&0x0104)!=0; next|=(state.Buttons&0x0208)!=0;
        }
       } catch(DllNotFoundException) { controller=false; }
      }
      if(esc&&!oldEsc&&!initializeInput) {
       PostMessage(window,0x0010,IntPtr.Zero,IntPtr.Zero);
       Application.ExitThread(); return;
      }
      oldEsc=esc;
      if(initializeInput)initializeInput=back||next||esc;
      else if(repeat.Advance(back==next?0:back?-1:1,watch.ElapsedMilliseconds)) {
       if(requested>=0) { Write(handle,address,TargetOffset,0); requested=-1; }
       if(Read(handle,address,CommandOffset,buffer)==0&&((back&&step>0)||(next&&step<steps)))
        Write(handle,address,CommandOffset,back?-1:1);
      }
      if(requested==step&&Read(handle,address,TargetOffset,buffer)==0)requested=-1;
      var area=TimelineBounds(window);
      if(area.IsEmpty) { if(overlay.Visible)overlay.Hide(); return; }
      if(overlay.Bounds!=area)overlay.Bounds=area;
      overlay.UpdateStep(step,requested);
      if(owner!=window) {
       if(overlay.Visible)overlay.Hide();
       owner=window;
       overlay.Show(new ReplayWindow(window));
      } else if(!overlay.Visible)overlay.Show();
     };
     timer.Start();
     Console.WriteLine("READY");
     Application.Run();
    }
   } finally { CloseHandle(handle); }
  }
 }
}
`;
