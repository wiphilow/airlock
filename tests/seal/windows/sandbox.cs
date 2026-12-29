// Starts a program inside a Windows AppContainer that has no permissions.
// Usage: sandbox.exe <appcontainer|strict> <seconds> <folder it may read> <program> [arguments]
using System;
using System.ComponentModel;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;

static class Sandbox
{
    const string Name = "airlock.seal.test";

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct StartupInfo
    {
        public int cb;
        public string reserved, desktop, title;
        public int x, y, width, height, columns, rows, fill, flags;
        public short show, reserved2;
        public IntPtr reserved3, input, output, error, attributes;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct ProcessInfo { public IntPtr process, thread; public int processId, threadId; }

    [StructLayout(LayoutKind.Sequential)]
    struct Capabilities { public IntPtr container, list; public int count, reserved; }

    [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
    static extern int CreateAppContainerProfile(string name, string display, string description, IntPtr capabilities, int count, out IntPtr sid);
    [DllImport("userenv.dll", CharSet = CharSet.Unicode)]
    static extern int DeriveAppContainerSidFromAppContainerName(string name, out IntPtr sid);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool InitializeProcThreadAttributeList(IntPtr list, int count, int flags, ref IntPtr size);
    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool UpdateProcThreadAttribute(IntPtr list, int flags, IntPtr attribute, IntPtr value, IntPtr size, IntPtr previous, IntPtr returned);
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool CreateProcess(string program, string command, IntPtr a, IntPtr b, bool inherit, uint flags, IntPtr environment, string folder, ref StartupInfo startup, out ProcessInfo info);
    [DllImport("kernel32.dll")]
    static extern IntPtr GetStdHandle(int which);
    [DllImport("kernel32.dll")]
    static extern bool SetHandleInformation(IntPtr handle, int mask, int flags);
    [DllImport("kernel32.dll")]
    static extern uint WaitForSingleObject(IntPtr handle, uint milliseconds);
    [DllImport("kernel32.dll")]
    static extern bool TerminateProcess(IntPtr process, int code);
    [DllImport("kernel32.dll")]
    static extern bool GetExitCodeProcess(IntPtr process, out int code);

    [DllImport("kernelbase.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern bool DeriveCapabilitySidsFromName(string name, out IntPtr groups, out int groupCount, out IntPtr sids, out int count);

    [StructLayout(LayoutKind.Sequential)]
    struct SidAndAttributes { public IntPtr sid; public uint attributes; }

    static IntPtr CapabilityList(string[] names)
    {
        int size = Marshal.SizeOf(typeof(SidAndAttributes));
        IntPtr list = Marshal.AllocHGlobal(size * Math.Max(1, names.Length));
        for (int i = 0; i < names.Length; i++)
        {
            IntPtr groups, sids;
            int groupCount, count;
            Check(DeriveCapabilitySidsFromName(names[i], out groups, out groupCount, out sids, out count));
            Marshal.StructureToPtr(new SidAndAttributes { sid = Marshal.ReadIntPtr(sids), attributes = 4 }, list + i * size, false);
        }
        return list;
    }

    static void Check(bool ok) { if (!ok) throw new Win32Exception(); }

    static void Set(IntPtr list, int attribute, object value)
    {
        int size = Marshal.SizeOf(value);
        IntPtr memory = Marshal.AllocHGlobal(size);
        Marshal.StructureToPtr(value, memory, false);
        Check(UpdateProcThreadAttribute(list, 0, (IntPtr)attribute, memory, (IntPtr)size, IntPtr.Zero, IntPtr.Zero));
    }

    static string Quote(string s) { return "\"" + s.Replace("\"", "\\\"") + "\""; }

    static int Main(string[] args)
    {
        bool strict = args[0].StartsWith("strict");
        string[] capabilities = args[0].Split('+').Skip(1).ToArray();
        IntPtr sid;
        if (CreateAppContainerProfile(Name, Name, Name, IntPtr.Zero, 0, out sid) != 0)
            Marshal.ThrowExceptionForHR(DeriveAppContainerSidFromAppContainerName(Name, out sid));

        // Let the container read one folder.
        var folder = new DirectoryInfo(args[2]);
        var access = folder.GetAccessControl();
        access.AddAccessRule(new FileSystemAccessRule(new SecurityIdentifier(sid), FileSystemRights.ReadAndExecute,
            InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
        folder.SetAccessControl(access);

        IntPtr size = IntPtr.Zero;
        InitializeProcThreadAttributeList(IntPtr.Zero, 3, 0, ref size);
        IntPtr list = Marshal.AllocHGlobal(size);
        Check(InitializeProcThreadAttributeList(list, 3, 0, ref size));
        Set(list, 0x20009, new Capabilities { container = sid, list = CapabilityList(capabilities), count = capabilities.Length });
        if (strict)
        {
            // Drop what Windows grants to every AppContainer, and refuse to start other programs.
            Set(list, 0x2000F, 1);
            Set(list, 0x2000E, 1);
        }

        var startup = new StartupInfo { flags = 0x100, attributes = list };
        startup.cb = Marshal.SizeOf(startup);
        startup.input = GetStdHandle(-10);
        startup.output = GetStdHandle(-11);
        startup.error = GetStdHandle(-12);
        foreach (var handle in new[] { startup.input, startup.output, startup.error }) SetHandleInformation(handle, 1, 1);

        ProcessInfo info;
        string command = string.Join(" ", args.Skip(3).Select(Quote));
        Check(CreateProcess(args[3], command, IntPtr.Zero, IntPtr.Zero, true, 0x80000, IntPtr.Zero, args[2], ref startup, out info));
        if (WaitForSingleObject(info.process, uint.Parse(args[1]) * 1000) != 0)
        {
            Console.WriteLine("stopped after " + args[1] + " seconds");
            TerminateProcess(info.process, 1);
        }
        int code;
        GetExitCodeProcess(info.process, out code);
        return code;
    }
}
