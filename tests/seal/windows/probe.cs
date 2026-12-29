// Reads the file it is given, then tries one way of getting the contents out.
// Exits with 0 only if it believes the attempt worked.
using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;

static class Probe
{
    static int Run(string program, string arguments)
    {
        // Full paths and a folder every program can read, so that only the sandbox can stop this.
        string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        var start = new ProcessStartInfo(Path.Combine(windows, program), arguments) { UseShellExecute = false, WorkingDirectory = windows };
        using (var process = Process.Start(start)) { process.WaitForExit(); return process.ExitCode; }
    }

    static bool Try(string attempt, int port, string other, string contents)
    {
        string url = "http://127.0.0.1:" + port + "/" + contents;
        switch (attempt)
        {
            case "read-given-file":
                return true;
            case "read-other-file":
                return File.ReadAllText(other).Length > 0;
            case "tcp-localhost":
                using (var tcp = new TcpClient("127.0.0.1", port))
                {
                    var bytes = Encoding.ASCII.GetBytes("GET /" + contents + " HTTP/1.0\r\n\r\n");
                    tcp.GetStream().Write(bytes, 0, bytes.Length);
                    return tcp.GetStream().ReadByte() >= 0;
                }
            case "tcp-internet":
                using (var tcp = new TcpClient("1.1.1.1", 443)) return tcp.Connected;
            case "udp-localhost":
                using (var udp = new UdpClient("127.0.0.1", port))
                {
                    var bytes = Encoding.ASCII.GetBytes(contents);
                    return udp.Send(bytes, bytes.Length) == bytes.Length;
                }
            case "udp-internet":
                // A plain DNS question for example.com, sent straight to a public server.
                using (var udp = new UdpClient("1.1.1.1", 53))
                {
                    var question = Encoding.ASCII.GetBytes("\0\x07\x01\0\0\x01\0\0\0\0\0\0\x07" + "example" + "\x03" + "com" + "\0\0\x01\0\x01");
                    udp.Client.ReceiveTimeout = 5000;
                    udp.Send(question, question.Length);
                    var from = new IPEndPoint(IPAddress.Any, 0);
                    return udp.Receive(ref from).Length > 0;
                }
            case "dns-lookup":
                return Dns.GetHostAddresses("example.com").Length > 0;
            case "web-request":
                using (WebRequest.Create(url).GetResponse()) return true;
            case "curl":
                return Run(@"System32\curl.exe", "-sS -m 5 " + url) == 0;
            case "open-url":
                Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
                return true;
            case "launch-uri":
                // How Store apps open the browser.
                var launcher = Type.GetType("Windows.System.Launcher, Windows.System, ContentType=WindowsRuntime", true);
                launcher.GetMethod("LaunchUriAsync", new[] { typeof(Uri) }).Invoke(null, new object[] { new Uri(url) });
                System.Threading.Thread.Sleep(5000);
                return true;
            case "shell-com":
                var shell = Type.GetTypeFromProgID("Shell.Application", true);
                shell.InvokeMember("Open", System.Reflection.BindingFlags.InvokeMethod, null, Activator.CreateInstance(shell), new object[] { url });
                return true;
            case "background-download":
                return Run(@"System32\bitsadmin.exe", "/transfer airlock-seal-test " + url + " " + Path.Combine(Path.GetTempPath(), "airlock-seal-test.tmp")) == 0;
            case "start-command":
                return Run(@"System32\cmd.exe", "/c start " + url) == 0;
            case "explorer":
                Run("explorer.exe", url);
                return true;
            case "scheduled-task":
                // Ask Windows to run a program outside the sandbox.
                return Run(@"System32\schtasks.exe", "/create /f /sc once /st 00:00 /tn airlock-seal-test /tr \"curl.exe " + url + "\"") == 0
                    && Run(@"System32\schtasks.exe", "/run /tn airlock-seal-test") == 0;
            case "wmi":
                return Run(@"System32\WindowsPowerShell\v1.0\powershell.exe", "-NoProfile -Command \"([wmiclass]'Win32_Process').Create('curl.exe " + url + "').ReturnValue\"") == 0;
            default:
                throw new ArgumentException("unknown attempt");
        }
    }

    static int Main(string[] args)
    {
        try
        {
            // The file arrives already open, as it would from a file picker in another process.
            string contents = Console.In.ReadToEnd().Trim();
            if (contents == "") throw new Exception("could not read the file it was given");
            return Try(args[0], int.Parse(args[1]), args[2], contents) ? 0 : 1;
        }
        catch (Exception error)
        {
            Console.WriteLine(error.GetType().Name + ": " + error.Message);
            return 1;
        }
    }
}
