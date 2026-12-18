# Музыка: уровень звука системы (~25 раз в секунду), что играет (Spotify или любой плеер Windows), управление. Только чтение и кнопки плеера.
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding $false
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Threading; using System.Collections.Concurrent;
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumeratorCo {}
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceEnumerator { [PreserveSig] int EnumAudioEndpoints(int f, int m, out IntPtr d); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice dev); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioMeterInformation { [PreserveSig] int GetPeakValue(out float p); }
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioEndpointVolume {
 [PreserveSig] int A(IntPtr p); [PreserveSig] int B(IntPtr p); [PreserveSig] int GetChannelCount(out int c); [PreserveSig] int SetMasterVolumeLevel(float f, ref Guid g); [PreserveSig] int SetMasterVolumeLevelScalar(float f, ref Guid g);
 [PreserveSig] int GetMasterVolumeLevel(out float f); [PreserveSig] int GetMasterVolumeLevelScalar(out float f); [PreserveSig] int C(uint c, float f, ref Guid g); [PreserveSig] int D(uint c, float f, ref Guid g); [PreserveSig] int E(uint c, out float f); [PreserveSig] int F(uint c, out float f);
 [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("1CB9AD4C-DBFA-4c32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioClient {
 [PreserveSig] int Initialize(int share, int flags, long buf, long per, IntPtr fmt, IntPtr ses); [PreserveSig] int GetBufferSize(out uint n); [PreserveSig] int GetStreamLatency(out long l); [PreserveSig] int GetCurrentPadding(out uint p);
 [PreserveSig] int IsFormatSupported(int m, IntPtr f, out IntPtr c); [PreserveSig] int GetMixFormat(out IntPtr f); [PreserveSig] int GetDevicePeriod(out long d, out long m); [PreserveSig] int Start(); [PreserveSig] int Stop(); [PreserveSig] int Reset();
 [PreserveSig] int SetEventHandle(IntPtr h); [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("C8ADBD64-E71E-48a0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioCaptureClient {
 [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong pos, out ulong qpc); [PreserveSig] int ReleaseBuffer(uint n); [PreserveSig] int GetNextPacketSize(out uint n); }
public static class Cap { // то, что звучит в колонках (loopback), разложенное по частотам
 const int N = 4096; static float[] ring = new float[N]; static int w; static object L = new object(); public static int Rate = 48000; static Thread th;
 public static void Start() { if (th != null) return; th = new Thread(Run); th.IsBackground = true; th.Start(); }
 static void Run() { while (true) { try { Loop(); } catch { } Thread.Sleep(2000); } }
 static void Loop() {
  var e = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo(); IMMDevice d; if (e.GetDefaultAudioEndpoint(0, 1, out d) != 0) return; object o; var g = typeof(IAudioClient).GUID; if (d.Activate(ref g, 23, IntPtr.Zero, out o) != 0) return; var ac = (IAudioClient)o;
  IntPtr f; ac.GetMixFormat(out f); int ch = Marshal.ReadInt16(f, 2); Rate = Marshal.ReadInt32(f, 4); int bits = Marshal.ReadInt16(f, 14); int tag = Marshal.ReadInt16(f, 0); bool flt = bits == 32 && (tag == 3 || tag == unchecked((short)0xFFFE));
  if (ac.Initialize(0, 0x00020000, 2000000, 0, f, IntPtr.Zero) != 0) return; var gi = typeof(IAudioCaptureClient).GUID; object co; ac.GetService(ref gi, out co); var cc = (IAudioCaptureClient)co; ac.Start(); int bpf = ch * bits / 8; DateTime chk = DateTime.Now;
  while (true) { Thread.Sleep(8); uint n; if (cc.GetNextPacketSize(out n) != 0) return; while (n > 0) { IntPtr p; uint fr, fl; ulong a, b; if (cc.GetBuffer(out p, out fr, out fl, out a, out b) != 0) return;
     lock (L) { for (int i = 0; i < fr; i++) { float s = 0; if ((fl & 2) == 0) for (int c = 0; c < ch; c++) { int off = i * bpf + c * bits / 8; s += flt ? BitConverter.ToSingle(BitConverter.GetBytes(Marshal.ReadInt32(p, off)), 0) : (bits == 16 ? Marshal.ReadInt16(p, off) / 32768f : 0); } ring[w] = s / ch; w = (w + 1) % N; } }
     cc.ReleaseBuffer(fr); cc.GetNextPacketSize(out n); }
   if ((DateTime.Now - chk).TotalSeconds > 4) { chk = DateTime.Now; IMMDevice d2; if (e.GetDefaultAudioEndpoint(0, 1, out d2) == 0 && d2 != null) { } } }
 }
 public static string Wave() { var o = new byte[1024]; lock (L) { for (int i = 0; i < 1024; i++) { double s = ring[(w - 1024 + i + N) % N]; o[i] = (byte)Math.Max(0, Math.Min(255, 128 + s * 127)); } } return Convert.ToBase64String(o); }
 // уровни: общий, бас, низ-середина, середина, верх и 24 полосы спектра
 public static string Bands() {
  int M = 2048; var re = new double[M]; var im = new double[M]; double rms = 0; lock (L) { for (int i = 0; i < M; i++) { double s = ring[(w - M + i + N) % N]; rms += s * s; re[i] = s * (0.5 - 0.5 * Math.Cos(2 * Math.PI * i / (M - 1))); } } rms = Math.Sqrt(rms / M);
  for (int i = 1, j = 0; i < M; i++) { int bit = M >> 1; for (; (j & bit) != 0; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { double t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (int len = 2; len <= M; len <<= 1) { double ang = -2 * Math.PI / len; for (int i = 0; i < M; i += len) for (int k = 0; k < len / 2; k++) { double cr = Math.Cos(ang * k), ci = Math.Sin(ang * k), ur = re[i + k], ui = im[i + k], vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; } }
  double hz = (double)Rate / M; Func<double, double, double> band = (a, b) => { int x = Math.Max(1, (int)(a / hz)), y = Math.Max(x + 1, (int)(b / hz)); double s = 0; for (int i = x; i < y && i < M / 2; i++) s += re[i] * re[i] + im[i] * im[i]; return Math.Sqrt(s / (y - x)) / M * 4; };
  var sb = new System.Text.StringBuilder(); sb.Append(rms.ToString("0.0000")); foreach (var q in new[] { band(35, 130), band(130, 500), band(500, 2500), band(2500, 10000) }) sb.Append(' ').Append(q.ToString("0.0000"));
  sb.Append(' '); for (int k = 0; k < 24; k++) { double a = 30 * Math.Pow(16000.0 / 30, k / 24.0), b = 30 * Math.Pow(16000.0 / 30, (k + 1) / 24.0); sb.Append(band(a, b).ToString("0.0000")); if (k < 23) sb.Append(','); } return sb.ToString();
 }
}
public static class Snd {
 static IAudioMeterInformation meter; static IAudioEndpointVolume vol; static DateTime at = DateTime.MinValue; static Guid none = Guid.Empty;
 public static ConcurrentQueue<string> Cmd = new ConcurrentQueue<string>();
 public static void Listen() { var t = new Thread(() => { string l; while ((l = Console.In.ReadLine()) != null) Cmd.Enqueue(l); Environment.Exit(0); }); t.IsBackground = true; t.Start(); }
 static void Open() { if (meter != null && (DateTime.Now - at).TotalSeconds < 5) return; at = DateTime.Now; try { var e = (IMMDeviceEnumerator)new MMDeviceEnumeratorCo(); IMMDevice d; if (e.GetDefaultAudioEndpoint(0, 1, out d) != 0) return; object o; var g = typeof(IAudioMeterInformation).GUID; d.Activate(ref g, 23, IntPtr.Zero, out o); meter = (IAudioMeterInformation)o; g = typeof(IAudioEndpointVolume).GUID; d.Activate(ref g, 23, IntPtr.Zero, out o); vol = (IAudioEndpointVolume)o; } catch { meter = null; } }
 public static float Peak() { Open(); float p = 0; try { if (meter != null) meter.GetPeakValue(out p); } catch { meter = null; } return p; }
 public static float Vol() { float v = -1; try { if (vol != null) vol.GetMasterVolumeLevelScalar(out v); } catch { } return v; }
 public static bool Mute() { bool m = false; try { if (vol != null) vol.GetMute(out m); } catch { } return m; }
 public static void SetVol(float v) { try { if (vol != null) vol.SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(1, v)), ref none); } catch { } }
 public static void SetMute(bool m) { try { if (vol != null) vol.SetMute(m, ref none); } catch { } }
}
'@
[Snd]::Listen(); [Cap]::Start()
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asT=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' } | Select-Object -First 1
function Wait-Op($op,[Type]$t){ $k=$asT.MakeGenericMethod($t).Invoke($null,@($op)); if($k.Wait(1500)){ $k.Result } }
$null=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime]
$null=[Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime]
$MT=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]; $mgr=Wait-Op ($MT::RequestAsync()) $MT
$PT=[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties]
$null=[Windows.Storage.Streams.IInputStream,Windows.Storage.Streams,ContentType=WindowsRuntime]; $ASR=[System.IO.WindowsRuntimeStreamExtensions].GetMethod("AsStreamForRead",[Type[]]@([Windows.Storage.Streams.IInputStream]))
function Get-Ses { if(-not $mgr){ return $null }; $all=@($mgr.GetSessions()); $sp=$all | Where-Object { $_.SourceAppUserModelId -match 'spotify' } | Select-Object -First 1; if($sp){ $sp } else { $mgr.GetCurrentSession() } }
$k=0; $lastKey=''; $cover=''
while($true){
  $c=$null; while([Snd]::Cmd.TryDequeue([ref]$c)){ $s=Get-Ses; $a,$v=$c -split ' ',2
    switch($a){ 'play'{ if($s){ $null=Wait-Op ($s.TryTogglePlayPauseAsync()) ([bool]) } } 'next'{ if($s){ $null=Wait-Op ($s.TrySkipNextAsync()) ([bool]) } } 'prev'{ if($s){ $null=Wait-Op ($s.TrySkipPreviousAsync()) ([bool]) } } 'vol'{ $null=[Snd]::Peak(); [Snd]::SetVol([float]::Parse($v,[Globalization.CultureInfo]::InvariantCulture)) } 'mute'{ [Snd]::SetMute(-not [Snd]::Mute()) } }
    $k=39 }
  try { [Console]::Out.WriteLine('A ' + [Cap]::Bands()); [Console]::Out.WriteLine('W ' + [Cap]::Wave()) } catch { exit }
  if($k % 40 -eq 0){
    $null=[Snd]::Peak(); $s=Get-Ses; $o=[ordered]@{ vol=[math]::Round([Snd]::Vol(),2); mute=[Snd]::Mute() }
    if($s){ $p=Wait-Op ($s.TryGetMediaPropertiesAsync()) $PT; $pb=$s.GetPlaybackInfo(); $tl=$s.GetTimelineProperties()
      $o.app=$s.SourceAppUserModelId; $o.st="$($pb.PlaybackStatus)"; $o.title=$p.Title; $o.artist=$p.Artist; $o.album=$p.AlbumTitle; $o.pos=$tl.Position.TotalSeconds; $o.dur=$tl.EndTime.TotalSeconds; $o.upd=$tl.LastUpdatedTime.ToUnixTimeMilliseconds()
      $key="$($o.app)|$($p.Title)|$($p.Artist)"; if($key -ne $lastKey){ $lastKey=$key; $cover=''; if($p.Thumbnail){ try { $rs=Wait-Op ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType]); $st=$ASR.Invoke($null,@($rs)); $ms=New-Object IO.MemoryStream; $st.CopyTo($ms); if($ms.Length -lt 1500000){ $cover='data:image/jpeg;base64,'+[Convert]::ToBase64String($ms.ToArray()) } } catch {} }; $o.cover=$cover } }
    try { [Console]::Out.WriteLine('M ' + (ConvertTo-Json -Compress $o)) } catch { exit } }
  [Console]::Out.Flush(); $k++; Start-Sleep -Milliseconds 30
}
