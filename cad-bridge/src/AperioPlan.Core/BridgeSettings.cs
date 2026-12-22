using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;

namespace AperioPlan.Core
{
    /// <summary>
    /// Einstellungen des CAD-Wächters in %APPDATA%\AperioPlan\cad-bridge.json.
    /// Der API-Schlüssel wird unter Windows (sowohl .NET 4.8 als auch .NET 8) mit DPAPI (CurrentUser) verschlüsselt.
    /// </summary>
    public class BridgeSettings
    {
        public string ServerUrl = "";
        public string Token = "";
        /// <summary>Lokaler Arbeitsbereich, spiegelt die Ordnerstruktur des Servers</summary>
        public string Workspace = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "AperioPlan", "Arbeitsbereich");
        /// <summary>Speichermaske nur für Dateien außerhalb des Arbeitsbereichs überspringen?</summary>
        public bool InterceptAllSaves = true;
        public bool CheckinOnClose = false;
        public string LastProjectId = "";
        /// <summary>Nur PCB-Wächter: Pfad zu kicad-cli (leer = automatisch suchen)</summary>
        public string KicadCli = "";

        /// <summary>Dateiname der Einstellungen: cad-bridge.json (SolidWorks) oder pcb-bridge.json (KiCad)</summary>
        public static string FileName = "cad-bridge.json";

        public static string ConfigDir
        {
            get
            {
                string appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
                if (string.IsNullOrEmpty(appData)) appData = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".config");
                return Path.Combine(appData, "AperioPlan");
            }
        }
        public static string ConfigFile => Path.Combine(ConfigDir, FileName);

        public bool IsConfigured => !string.IsNullOrWhiteSpace(ServerUrl) && !string.IsNullOrWhiteSpace(Token);

        public static BridgeSettings Load()
        {
            var s = new BridgeSettings();
            try
            {
                if (!File.Exists(ConfigFile)) return s;
                var d = Json.ParseObject(File.ReadAllText(ConfigFile, Encoding.UTF8));
                s.ServerUrl = d.Str("serverUrl") ?? "";
                s.Token = Unprotect(d.Str("token") ?? "");
                s.Workspace = d.Str("workspace") ?? s.Workspace;
                s.InterceptAllSaves = !d.ContainsKey("interceptAllSaves") || d.Bool("interceptAllSaves");
                s.CheckinOnClose = d.Bool("checkinOnClose");
                s.LastProjectId = d.Str("lastProjectId") ?? "";
                s.KicadCli = d.Str("kicadCli") ?? "";
            }
            catch { /* beschädigte Datei – Standardwerte */ }
            return s;
        }

        public void Save()
        {
            Directory.CreateDirectory(ConfigDir);
            var d = new Dictionary<string, object>
            {
                ["serverUrl"] = ServerUrl, ["token"] = Protect(Token), ["workspace"] = Workspace,
                ["interceptAllSaves"] = InterceptAllSaves, ["checkinOnClose"] = CheckinOnClose, ["lastProjectId"] = LastProjectId, ["kicadCli"] = KicadCli,
            };
            File.WriteAllText(ConfigFile, Json.Stringify(d), Encoding.UTF8);
        }

        public ApiClient CreateClient() => new ApiClient(ServerUrl, Token);

        private const string Prefix = "dpapi:";

        public static string Protect(string plain)
        {
            if (string.IsNullOrEmpty(plain)) return "";
            if (!RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) return plain;
            var bytes = WinDpapi.Protect(Encoding.UTF8.GetBytes(plain));
            return Prefix + Convert.ToBase64String(bytes);
        }

        public static string Unprotect(string stored)
        {
            if (string.IsNullOrEmpty(stored) || !stored.StartsWith(Prefix, StringComparison.Ordinal)) return stored ?? "";
            if (!RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) throw new PlatformNotSupportedException("DPAPI nur unter Windows");
            var bytes = WinDpapi.Unprotect(Convert.FromBase64String(stored.Substring(Prefix.Length)));
            return Encoding.UTF8.GetString(bytes);
        }
    }

    /// <summary>Abhängigkeitsfreie Windows-DPAPI (CurrentUser) für .NET 4.8 und .NET 8 ohne NuGet-Konflikte.</summary>
    internal static class WinDpapi
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct DATA_BLOB { public int cbData; public IntPtr pbData; }

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CryptProtectData(ref DATA_BLOB pDataIn, string szDataDescr, IntPtr pOptionalEntropy, IntPtr pvReserved, IntPtr pPromptStruct, int dwFlags, out DATA_BLOB pDataOut);

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CryptUnprotectData(ref DATA_BLOB pDataIn, IntPtr ppszDataDescr, IntPtr pOptionalEntropy, IntPtr pvReserved, IntPtr pPromptStruct, int dwFlags, out DATA_BLOB pDataOut);

        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern IntPtr LocalFree(IntPtr hMem);

        public static byte[] Protect(byte[] plain)
        {
            var input = new DATA_BLOB { cbData = plain.Length, pbData = Marshal.AllocHGlobal(plain.Length) };
            try
            {
                Marshal.Copy(plain, 0, input.pbData, plain.Length);
                if (!CryptProtectData(ref input, null, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, out var output))
                    throw new InvalidOperationException("DPAPI-Verschlüsselung fehlgeschlagen: " + Marshal.GetLastWin32Error());
                try
                {
                    var res = new byte[output.cbData];
                    Marshal.Copy(output.pbData, res, 0, output.cbData);
                    return res;
                }
                finally { if (output.pbData != IntPtr.Zero) LocalFree(output.pbData); }
            }
            finally { if (input.pbData != IntPtr.Zero) Marshal.FreeHGlobal(input.pbData); }
        }

        public static byte[] Unprotect(byte[] cipher)
        {
            var input = new DATA_BLOB { cbData = cipher.Length, pbData = Marshal.AllocHGlobal(cipher.Length) };
            try
            {
                Marshal.Copy(cipher, 0, input.pbData, cipher.Length);
                if (!CryptUnprotectData(ref input, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, out var output))
                    throw new InvalidOperationException("DPAPI-Entschlüsselung fehlgeschlagen: " + Marshal.GetLastWin32Error());
                try
                {
                    var res = new byte[output.cbData];
                    Marshal.Copy(output.pbData, res, 0, output.cbData);
                    return res;
                }
                finally { if (output.pbData != IntPtr.Zero) LocalFree(output.pbData); }
            }
            finally { if (input.pbData != IntPtr.Zero) Marshal.FreeHGlobal(input.pbData); }
        }
    }

    /// <summary>Übersetzt Ablagepfade des Servers in lokale Pfade des Arbeitsbereichs und zurück.</summary>
    public class Workspace
    {
        public string Root { get; }
        private readonly string _rootWithSep;
        public Workspace(string root)
        {
            Root = Path.GetFullPath(root).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            _rootWithSep = Root + Path.DirectorySeparatorChar;
        }

        public string LocalPath(string serverPath)
        {
            string rel = (serverPath ?? "").Replace('/', Path.DirectorySeparatorChar).TrimStart(Path.DirectorySeparatorChar);
            string full = Path.GetFullPath(Path.Combine(Root, rel));
            if (!IsInside(full)) throw new InvalidOperationException("Pfad außerhalb des Arbeitsbereichs");
            return full;
        }

        public bool Contains(string localPath)
        {
            if (string.IsNullOrEmpty(localPath)) return false;
            return IsInside(Path.GetFullPath(localPath));
        }

        private bool IsInside(string fullPath) =>
            string.Equals(fullPath, Root, StringComparison.OrdinalIgnoreCase)
            || fullPath.StartsWith(_rootWithSep, StringComparison.OrdinalIgnoreCase);

        /// <summary>Schreibschutz für nicht ausgecheckte Dateien – verhindert versehentliches Überschreiben.</summary>
        public static void SetReadOnly(string file, bool readOnly)
        {
            if (!File.Exists(file)) return;
            var a = File.GetAttributes(file);
            File.SetAttributes(file, readOnly ? a | FileAttributes.ReadOnly : a & ~FileAttributes.ReadOnly);
        }
    }
}
