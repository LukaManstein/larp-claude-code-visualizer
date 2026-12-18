# Раз в 3 секунды печатает JSON: диски, их температура и занятые процессы. Только чтение, без прав администратора.
$ErrorActionPreference='SilentlyContinue'
[Console]::OutputEncoding=New-Object Text.UTF8Encoding $false
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using Microsoft.Win32.SafeHandles;
public static class Dk {
 [DllImport("kernel32.dll",SetLastError=true,CharSet=CharSet.Unicode)] static extern SafeFileHandle CreateFile(string n,uint a,uint s,IntPtr p,uint c,uint f,IntPtr t);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool DeviceIoControl(SafeFileHandle h,uint c,byte[] i,int il,byte[] o,int ol,out int r,IntPtr ov);
 static byte[] Q(int d,uint code,byte[] b,int n){ using(var h=CreateFile(@"\\.\PhysicalDrive"+d,0,3,IntPtr.Zero,3,0,IntPtr.Zero)){ if(h.IsInvalid) return null; var o=new byte[n]; int r; return DeviceIoControl(h,code,b,b==null?0:b.Length,o,n,out r,IntPtr.Zero)?o:null; } }
 public static int Nvme(int d,out int used){ used=-1; var b=new byte[560]; int[] v={50,0,3,2,2,0,40,512}; for(int i=0;i<8;i++) BitConverter.GetBytes(v[i]).CopyTo(b,i*4); var o=Q(d,0x2D1400,b,560); if(o==null) return -1; used=o[53]; return BitConverter.ToUInt16(o,49)-273; }
 public static int Sata(int d){ var o=Q(d,0x2D1100,null,516); if(o==null) return -1; for(int i=0;i<30;i++){ int p=6+i*12; if(o[p]==194) return o[p+5]; } return -1; }
}
'@
$phys=@(Get-PhysicalDisk | Where-Object { $_.BusType -in 'NVMe','SATA' } | ForEach-Object { [pscustomobject]@{ n=[int]$_.DeviceId; name=$_.FriendlyName; bus="$($_.BusType)" } })
$k=0; $temps=@{}; $used=@{}; $prev=@{}; $pt=Get-Date
while($true){
  if($k % 10 -eq 0){ foreach($p in $phys){ if($p.bus -eq 'NVMe'){ $u=0; $temps[$p.n]=[Dk]::Nvme($p.n,[ref]$u); $used[$p.n]=$u } else { $temps[$p.n]=[Dk]::Sata($p.n) } } }
  $io=@{}; foreach($q in Get-CimInstance Win32_PerfFormattedData_PerfDisk_PhysicalDisk){ if($q.Name -match '^(\d+)\s*(.*)$'){ $io[[int]$Matches[1]]=@($Matches[2],[double]$q.DiskReadBytesPersec,[double]$q.DiskWriteBytesPersec,[int]$q.PercentDiskTime) } }
  $disks=@(foreach($p in $phys){ $q=$io[$p.n]; [ordered]@{ n=$p.n; name=$p.name; bus=$p.bus; l=$(if($q){$q[0]}else{''}); r=$(if($q){$q[1]}else{0}); w=$(if($q){$q[2]}else{0}); busy=$(if($q){[math]::Min(100,$q[3])}else{0}); t=$temps[$p.n]; wear=$used[$p.n] } })
  $vol=@([IO.DriveInfo]::GetDrives() | Where-Object { $_.DriveType -eq 'Fixed' -and $_.IsReady } | ForEach-Object { [ordered]@{ l=$_.Name.Substring(0,2); size=$_.TotalSize; free=$_.AvailableFreeSpace } })
  $now=Get-Date; $dt=($now-$pt).TotalSeconds*[Environment]::ProcessorCount; $cur=@{}; $rows=@{}
  foreach($x in [Diagnostics.Process]::GetProcesses()){ $c=0; try{ $c=$x.TotalProcessorTime.TotalSeconds }catch{}; $cur[$x.Id]=$c; $d=0; if($prev.ContainsKey($x.Id)){ $d=[math]::Max(0,$c-$prev[$x.Id]) }; $r=$rows[$x.ProcessName]; if(-not $r){ $r=@(0.0,0.0,0); $rows[$x.ProcessName]=$r }; $r[0]+=$d; $r[1]+=$x.WorkingSet64; $r[2]++; $x.Dispose() }
  $prev=$cur; $pt=$now
  $list=@($rows.GetEnumerator() | Where-Object { $_.Key -ne 'Idle' } | ForEach-Object { [pscustomobject]@{ name=$_.Key; cpu=[math]::Round(100*$_.Value[0]/[math]::Max($dt,0.1),1); ram=$_.Value[1]; n=$_.Value[2] } })
  $top=@($list | Sort-Object cpu -Descending | Select-Object -First 8)+@($list | Sort-Object ram -Descending | Select-Object -First 8) | Sort-Object name -Unique
  try { [Console]::Out.WriteLine((ConvertTo-Json -Compress -Depth 4 ([ordered]@{ disks=$disks; vol=$vol; top=@($top) }))); [Console]::Out.Flush() } catch { exit }
  $k++; Start-Sleep 3
}
