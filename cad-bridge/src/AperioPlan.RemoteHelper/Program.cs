// AperioPlan Fernsteuerung – kleines Hilfsprogramm für Windows.
// Es läuft unten rechts im Infobereich, verbindet sich mit AperioPlan und führt Maus- und Tastatureingaben
// eines Kollegen aus – aber erst nach ausdrücklicher lokaler Bestätigung am Windows-Arbeitsplatz.
// Ein Klick auf das Banner „Steuerung beenden“ (oder per Strg+Alt+Pause) beendet die Fernsteuerung sofort.
using System;
using System.Drawing;
using System.IO;
using System.Net.WebSockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace AperioPlan.RemoteHelper;

internal static class Program
{
    [STAThread]
    private static void Main()
    {
        using var single = new Mutex(true, "AperioPlan-Fernsteuerung", out var first);
        if (!first) { MessageBox.Show("Die AperioPlan Fernsteuerung läuft bereits (Symbol unten rechts).", "AperioPlan"); return; }
        ApplicationConfiguration.Initialize();
        Application.Run(new TrayApp());
    }
}

internal static class LocalDpapi
{
    private const string Prefix = "dpapi:";
    [StructLayout(LayoutKind.Sequential)] private struct DATA_BLOB { public int cbData; public IntPtr pbData; }
    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern bool CryptProtectData(ref DATA_BLOB pIn, string desc, IntPtr ent, IntPtr res, IntPtr prompt, int flags, out DATA_BLOB pOut);
    [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)] private static extern bool CryptUnprotectData(ref DATA_BLOB pIn, IntPtr desc, IntPtr ent, IntPtr res, IntPtr prompt, int flags, out DATA_BLOB pOut);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern IntPtr LocalFree(IntPtr hMem);

    public static string Protect(string plain)
    {
        if (string.IsNullOrEmpty(plain)) return "";
        var raw = Encoding.UTF8.GetBytes(plain);
        var inp = new DATA_BLOB { cbData = raw.Length, pbData = Marshal.AllocHGlobal(raw.Length) };
        try
        {
            Marshal.Copy(raw, 0, inp.pbData, raw.Length);
            if (!CryptProtectData(ref inp, null, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, out var outp)) return plain;
            try
            {
                var res = new byte[outp.cbData];
                Marshal.Copy(outp.pbData, res, 0, outp.cbData);
                return Prefix + Convert.ToBase64String(res);
            }
            finally { if (outp.pbData != IntPtr.Zero) LocalFree(outp.pbData); }
        }
        finally { if (inp.pbData != IntPtr.Zero) Marshal.FreeHGlobal(inp.pbData); }
    }

    public static string Unprotect(string stored)
    {
        if (string.IsNullOrEmpty(stored) || !stored.StartsWith(Prefix, StringComparison.Ordinal)) return stored ?? "";
        var raw = Convert.FromBase64String(stored[Prefix.Length..]);
        var inp = new DATA_BLOB { cbData = raw.Length, pbData = Marshal.AllocHGlobal(raw.Length) };
        try
        {
            Marshal.Copy(raw, 0, inp.pbData, raw.Length);
            if (!CryptUnprotectData(ref inp, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, 0, out var outp)) return "";
            try
            {
                var res = new byte[outp.cbData];
                Marshal.Copy(outp.pbData, res, 0, outp.cbData);
                return Encoding.UTF8.GetString(res);
            }
            finally { if (outp.pbData != IntPtr.Zero) LocalFree(outp.pbData); }
        }
        finally { if (inp.pbData != IntPtr.Zero) Marshal.FreeHGlobal(inp.pbData); }
    }
}

internal sealed class Settings
{
    public string Server { get; set; } = "";
    public string Token { get; set; } = "";
    public int Screen { get; set; }

    private static string FilePath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "AperioPlan", "fernsteuerung.json");

    public static Settings Load()
    {
        try
        {
            var s = JsonSerializer.Deserialize<Settings>(File.ReadAllText(FilePath)) ?? new Settings();
            s.Token = LocalDpapi.Unprotect(s.Token);
            return s;
        }
        catch { return new Settings(); }
    }

    public void Save()
    {
        Directory.CreateDirectory(Path.GetDirectoryName(FilePath)!);
        var copy = new Settings { Server = Server, Token = LocalDpapi.Protect(Token), Screen = Screen };
        File.WriteAllText(FilePath, JsonSerializer.Serialize(copy));
    }
}

internal sealed class TrayApp : ApplicationContext
{
    private const int MaxMessageBytes = 64 * 1024;
    private readonly NotifyIcon _icon = new();
    private readonly Settings _settings = Settings.Load();
    private readonly SynchronizationContext _ui;
    private readonly ToolStripMenuItem _status = new("Nicht verbunden") { Enabled = false };
    private readonly ToolStripMenuItem _stop = new("Steuerung beenden") { Enabled = false };
    private readonly SemaphoreSlim _sendLock = new(1, 1);
    private CancellationTokenSource _cts = new();
    private ClientWebSocket _ws;
    private volatile string _controller;
    private volatile bool _askingConsent;
    private BannerForm _banner;
    private readonly HotkeyWindow _hotkey;

    public TrayApp()
    {
        _ui = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();
        var menu = new ContextMenuStrip();
        menu.Items.Add(_status);
        menu.Items.Add(new ToolStripSeparator());
        _stop.Click += (_, _) => StopControl(true);
        menu.Items.Add(_stop);
        var screens = new ToolStripMenuItem("Bildschirm");
        for (var i = 0; i < Screen.AllScreens.Length; i++)
        {
            var idx = i;
            var s = Screen.AllScreens[i];
            var item = new ToolStripMenuItem($"{i + 1}: {s.Bounds.Width} × {s.Bounds.Height}{(s.Primary ? " (Haupt)" : "")}") { Checked = idx == _settings.Screen };
            item.Click += (_, _) => { _settings.Screen = idx; _settings.Save(); foreach (ToolStripMenuItem x in screens.DropDownItems) x.Checked = x == item; };
            screens.DropDownItems.Add(item);
        }
        menu.Items.Add(screens);
        menu.Items.Add("Verbindung einrichten …", null, (_, _) => Configure());
        menu.Items.Add("Beenden", null, (_, _) => { _cts.Cancel(); StopControl(true); _icon.Visible = false; Application.Exit(); });
        _icon.ContextMenuStrip = menu;
        _icon.Icon = SystemIcons.Application;
        _icon.Text = "AperioPlan Fernsteuerung";
        _icon.Visible = true;
        _icon.DoubleClick += (_, _) => Configure();
        _hotkey = new HotkeyWindow(() => StopControl(true));
        if (string.IsNullOrWhiteSpace(_settings.Server) || string.IsNullOrWhiteSpace(_settings.Token)) Configure();
        else Start();
    }

    private void Configure()
    {
        using var f = new SetupForm(_settings);
        if (f.ShowDialog() != DialogResult.OK) return;
        _settings.Save();
        _cts.Cancel();
        _cts = new CancellationTokenSource();
        Start();
    }

    private void SetStatus(string text) => _ui.Post(_ => { _status.Text = text; _icon.Text = Truncate("AperioPlan Fernsteuerung – " + text, 63); }, null);
    private static string Truncate(string s, int n) => s.Length <= n ? s : s[..n];

    private void Start() => _ = Task.Run(() => Loop(_cts.Token));

    private async Task Loop(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            ClientWebSocket ws = null;
            try
            {
                var baseUrl = _settings.Server.Trim().TrimEnd('/');
                if (!baseUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
                {
                    SetStatus("Nur verschlüsselte https://-Verbindungen erlaubt");
                    try { await Task.Delay(10000, ct); } catch { break; }
                    continue;
                }
                ws = new ClientWebSocket();
                _ws = ws;
                ws.Options.SetRequestHeader("Authorization", "Bearer " + _settings.Token.Trim());
                var wsUrl = "wss://" + baseUrl[8..] + "/api/ws?client=remote-helper";
                SetStatus("Verbinde …");
                await ws.ConnectAsync(new Uri(wsUrl), ct);
                SetStatus("Bereit – wartet auf Freigabe im Anruf");
                using var ping = new System.Threading.Timer(_ => _ = Send(new { type = "ping" }), null, 25000, 25000);
                var buf = new byte[16 * 1024];
                using var ms = new MemoryStream();
                while (ws.State == WebSocketState.Open && !ct.IsCancellationRequested)
                {
                    var r = await ws.ReceiveAsync(buf, ct);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                    if (ms.Length + r.Count > MaxMessageBytes) { ms.SetLength(0); break; }
                    ms.Write(buf, 0, r.Count);
                    if (!r.EndOfMessage) continue;
                    var text = Encoding.UTF8.GetString(ms.GetBuffer(), 0, (int)ms.Length);
                    ms.SetLength(0);
                    Handle(text);
                }
            }
            catch (OperationCanceledException) { break; }
            catch (Exception e) { SetStatus("Keine Verbindung: " + e.Message); }
            finally
            {
                if (ReferenceEquals(_ws, ws)) _ws = null;
                try { ws?.Dispose(); } catch { }
            }
            StopControl(false);
            try { await Task.Delay(5000, ct); } catch { break; }
        }
    }

    private async Task Send(object o)
    {
        var ws = _ws;
        if (ws == null || ws.State != WebSocketState.Open) return;
        await _sendLock.WaitAsync().ConfigureAwait(false);
        try
        {
            if (ws.State == WebSocketState.Open)
                await ws.SendAsync(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(o)), WebSocketMessageType.Text, true, CancellationToken.None).ConfigureAwait(false);
        }
        catch { /* nächster Versuch */ }
        finally { _sendLock.Release(); }
    }

    private void Handle(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var ev = doc.RootElement.TryGetProperty("event", out var e) ? e.GetString() : null;
        var data = doc.RootElement.TryGetProperty("data", out var d) ? d : default;
        switch (ev)
        {
            case "remote.start":
                var ctrlId = data.TryGetProperty("controller", out var c) ? c.GetString() : "?";
                var ctrlName = data.TryGetProperty("controllerName", out var cn) ? cn.GetString() : ctrlId;
                RequestLocalConsent(ctrlId ?? "?", ctrlName ?? "Ein Kollege");
                break;
            case "remote.stop":
                StopControl(false);
                break;
            case "remote.input" when _controller != null:
                var screen = Screen.AllScreens[Math.Clamp(_settings.Screen, 0, Screen.AllScreens.Length - 1)];
                Input.Apply(data, screen.Bounds);
                break;
        }
    }

    private void RequestLocalConsent(string controllerId, string controllerName)
    {
        if (_askingConsent) return;
        _askingConsent = true;
        _ui.Post(_ =>
        {
            try
            {
                var answer = MessageBox.Show(
                    $"{controllerName} möchte Ihren Bildschirm über AperioPlan fernsteuern.\n\nZugriff auf Maus und Tastatur jetzt lokal erlauben?\n(Beenden jederzeit über das Banner oder Strg+Alt+Pause)",
                    "AperioPlan Fernsteuerung bestätigen",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Warning,
                    MessageBoxDefaultButton.Button2,
                    MessageBoxOptions.DefaultDesktopOnly);
                if (answer == DialogResult.Yes)
                {
                    _controller = controllerId;
                    _stop.Enabled = true;
                    SetStatus("Wird ferngesteuert von " + controllerName);
                    ShowBanner(controllerName);
                }
                else
                {
                    _controller = null;
                    _ = Send(new { type = "remote-stop-helper" });
                }
            }
            finally { _askingConsent = false; }
        }, null);
    }

    private void ShowBanner(string controllerName)
    {
        HideBanner();
        var screen = Screen.AllScreens[Math.Clamp(_settings.Screen, 0, Screen.AllScreens.Length - 1)];
        _banner = new BannerForm(controllerName, screen.WorkingArea, () => StopControl(true));
        _banner.Show();
    }

    private void HideBanner()
    {
        if (_banner == null) return;
        try { _banner.Close(); _banner.Dispose(); } catch { }
        _banner = null;
    }

    private void StopControl(bool tellServer)
    {
        var had = _controller != null;
        _controller = null;
        Input.ReleaseAll();
        _ui.Post(_ => { _stop.Enabled = false; HideBanner(); }, null);
        SetStatus("Bereit – wartet auf Freigabe im Anruf");
        if (tellServer && had) _ = Send(new { type = "remote-stop-helper" });
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing) { HideBanner(); _icon.Dispose(); _hotkey.Dispose(); _sendLock.Dispose(); }
        base.Dispose(disposing);
    }
}

/// <summary>Dauerhaft sichtbares Warnbanner am oberen Bildschirmrand während aktiver Fernsteuerung</summary>
internal sealed class BannerForm : Form
{
    public BannerForm(string controllerName, Rectangle area, Action onStop)
    {
        FormBorderStyle = FormBorderStyle.None;
        TopMost = true;
        ShowInTaskbar = false;
        BackColor = Color.FromArgb(185, 28, 28);
        ForeColor = Color.White;
        Width = 460;
        Height = 36;
        StartPosition = FormStartPosition.Manual;
        Location = new Point(area.Left + (area.Width - Width) / 2, area.Top + 6);
        var label = new Label { Text = $"Fernsteuerung aktiv: {controllerName} (Strg+Alt+Pause)", AutoSize = false, Left = 12, Top = 8, Width = 330, Height = 20, ForeColor = Color.White, Font = new Font("Segoe UI", 9f, FontStyle.Bold) };
        var btn = new Button { Text = "Beenden", Left = 352, Top = 5, Width = 96, Height = 26, BackColor = Color.White, ForeColor = Color.FromArgb(185, 28, 28), FlatStyle = FlatStyle.Flat };
        btn.Click += (_, _) => onStop();
        Controls.AddRange(new Control[] { label, btn });
    }
}

/// <summary>Notbremse Strg+Alt+Pause beendet die Fernsteuerung jederzeit</summary>
internal sealed class HotkeyWindow : NativeWindow, IDisposable
{
    private readonly Action _onHotkey;
    public HotkeyWindow(Action onHotkey)
    {
        _onHotkey = onHotkey;
        CreateHandle(new CreateParams());
        Native.RegisterHotKey(Handle, 1, 0x0001 | 0x0002, 0x13); // Alt + Strg + Pause
    }
    protected override void WndProc(ref Message m)
    {
        if (m.Msg == 0x0312) _onHotkey();
        base.WndProc(ref m);
    }
    public void Dispose() { Native.UnregisterHotKey(Handle, 1); DestroyHandle(); }
}

internal sealed class SetupForm : Form
{
    public SetupForm(Settings s)
    {
        Text = "AperioPlan Fernsteuerung einrichten";
        Width = 520; Height = 300; FormBorderStyle = FormBorderStyle.FixedDialog; MaximizeBox = false; StartPosition = FormStartPosition.CenterScreen;
        var info = new Label { Left = 16, Top = 12, Width = 470, Height = 54, Text = "HTTPS-Adresse von AperioPlan und ein persönlicher Zugangsschlüssel.\nDen Schlüssel erstellen Sie in AperioPlan unter Einstellungen → API-Schlüssel (beginnt mit ap_)." };
        var l1 = new Label { Left = 16, Top = 74, Width = 470, Text = "Adresse (z. B. https://aperioplan.firma.local)" };
        var server = new TextBox { Left = 16, Top = 96, Width = 470, Text = s.Server };
        var l2 = new Label { Left = 16, Top = 128, Width = 470, Text = "Zugangsschlüssel" };
        var token = new TextBox { Left = 16, Top = 150, Width = 470, Text = s.Token, UseSystemPasswordChar = true };
        var ok = new Button { Text = "Speichern und verbinden", Left = 286, Top = 200, Width = 200, DialogResult = DialogResult.OK };
        ok.Click += (_, _) =>
        {
            var srv = server.Text.Trim();
            if (!srv.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                MessageBox.Show("Bitte eine verschlüsselte https://-Adresse eingeben.", "AperioPlan", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                DialogResult = DialogResult.None;
                return;
            }
            s.Server = srv; s.Token = token.Text.Trim();
        };
        Controls.AddRange(new Control[] { info, l1, server, l2, token, ok });
        AcceptButton = ok;
    }
}
