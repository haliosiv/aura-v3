using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net.NetworkInformation;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Windows.Devices.Bluetooth;
using Windows.Devices.Enumeration;
using Windows.Foundation;
using Windows.Media.Control;
using Windows.UI.Notifications;
using Windows.UI.Notifications.Management;

namespace AuraWindowsConnector
{
    internal sealed class ConnectorApp : ApplicationContext
    {
        private static readonly StreamWriter StdOutWriter = new StreamWriter(
            Console.OpenStandardOutput(),
            new UTF8Encoding(false))
        {
            AutoFlush = true
        };
        private static readonly object StdOutLock = new object();

        private static readonly JavaScriptSerializer Json = new JavaScriptSerializer
        {
            MaxJsonLength = 1024 * 1024
        };

        [DllImport("shell32.dll")]
        private static extern int SHQueryUserNotificationState(out int pquns);

        private sealed class CachedAppVisual
        {
            public string IconDataUrl;
            public string AccentColor;
        }

        private readonly SynchronizationContext _uiContext;
        private readonly System.Windows.Forms.Timer _reconcileTimer;
        private readonly Dictionary<uint, DateTimeOffset> _activeIds = new Dictionary<uint, DateTimeOffset>();
        private readonly HashSet<uint> _emittedIds = new HashSet<uint>();
        private readonly Dictionary<string, CachedAppVisual> _appVisualCache =
            new Dictionary<string, CachedAppVisual>(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, CachedAppVisual> _mediaArtworkCache =
            new Dictionary<string, CachedAppVisual>(StringComparer.OrdinalIgnoreCase);
        private readonly object _stateLock = new object();

        private GlobalSystemMediaTransportControlsSessionManager _mediaManager;
        private GlobalSystemMediaTransportControlsSession _activeMediaSession;
        private bool _mediaEventsSubscribed;
        private UserNotificationListener _listener;

        private bool _audioAvailable;
        private bool _bluetoothAvailable;
        private bool _networkAvailable;
        private bool _usbAvailable;
        private IAudioEndpointVolume _audioEndpoint;
        private AudioVolumeCallback _audioCallback;
        private DeviceWatcher _btWatcher;
        private bool _btEnumerationDone;
        private readonly Dictionary<string, string> _btDevices =
            new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        private UsbDeviceMonitorForm _usbForm;
        private UserNotificationListenerAccessStatus? _lastAccessStatus;
        private DateTimeOffset _baselineTime = DateTimeOffset.UtcNow;
        private bool _baselineCaptured;
        private bool _isSuspended;
        private bool _isReconciling;
        private int _consecutiveErrors;
        private DateTimeOffset _nextRetryAt = DateTimeOffset.MinValue;
        private bool _subscribed;

        public ConnectorApp(bool requestAccessOnStart)
        {
            _uiContext = SynchronizationContext.Current ?? new WindowsFormsSynchronizationContext();

            _reconcileTimer = new System.Windows.Forms.Timer
            {
                Interval = 3000
            };
            _reconcileTimer.Tick += async (s, e) => await ReconcileSafeAsync(false);

            SystemEvents.PowerModeChanged += OnPowerModeChanged;

            StartStdinListener();

            _uiContext.Post(async _ =>
            {
                await InitializeAsync(requestAccessOnStart);
            }, null);
        }

        private void StartStdinListener()
        {
            var thread = new Thread(() =>
            {
                try
                {
                    using (var reader = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8))
                    {
                        string line;
                        while ((line = reader.ReadLine()) != null)
                        {
                        var cmd = line.Trim().ToLowerInvariant();
                        if (cmd == "request_access" || cmd == "{\"cmd\":\"request_access\"}")
                        {
                            _uiContext.Post(async _ => await RequestAccessExplicitAsync(), null);
                        }
                        else if (cmd == "reconcile" || cmd == "{\"cmd\":\"reconcile\"}")
                        {
                            _uiContext.Post(async _ => await ReconcileSafeAsync(true), null);
                        }
                        else if (cmd == "status" || cmd == "{\"cmd\":\"status\"}")
                        {
                            _uiContext.Post(_ => EmitCurrentStatusSnapshot(), null);
                        }
                        else if (cmd == "quit" || cmd == "{\"cmd\":\"quit\"}")
                        {
                            _uiContext.Post(_ => Shutdown(), null);
                            break;
                        }
                        else if (line.Trim().StartsWith("{", StringComparison.Ordinal))
                        {
                            var rawJson = line.Trim();
                            _uiContext.Post(async _ => await HandleJsonCommandAsync(rawJson), null);
                        }
                    }
                    }
                }
                catch
                {
                    // Stdin closed when parent exits
                }
            })
            {
                IsBackground = true,
                Name = "AuraStdinReader"
            };
            thread.Start();
        }

        private async Task InitializeAsync(bool requestAccessOnStart)
        {
            InitializeSystemProviders();
            await InitializeMediaManagerAsync();

            try
            {
                _listener = UserNotificationListener.Current;
            }
            catch (Exception ex)
            {
                HandleWinRtException("UserNotificationListener.Current", ex);
                return;
            }

            if (requestAccessOnStart)
            {
                await RequestAccessExplicitAsync();
            }
            else
            {
                await CheckAndStartAsync();
            }
        }

        private async Task RequestAccessExplicitAsync()
        {
            if (_listener == null)
            {
                try
                {
                    _listener = UserNotificationListener.Current;
                }
                catch (Exception ex)
                {
                    HandleWinRtException("UserNotificationListener.Current", ex);
                    return;
                }
            }

            Form anchorForm = null;
            bool fallbackToCurrentStatus = false;
            try
            {
                var currentStatus = _listener.GetAccessStatus();
                if (currentStatus == UserNotificationListenerAccessStatus.Allowed)
                {
                    await HandleAccessStatusTransitionAsync(currentStatus, true);
                    return;
                }

                // Ensure a visible foreground UI window context on the STA UI thread for RequestAccessAsync()
                anchorForm = new Form
                {
                    Text = "Aura V3 - Izin Notifikasi",
                    Width = 340,
                    Height = 90,
                    FormBorderStyle = FormBorderStyle.FixedToolWindow,
                    ShowInTaskbar = false,
                    TopMost = true,
                    StartPosition = FormStartPosition.CenterScreen,
                    Opacity = 0.96
                };
                anchorForm.Show();
                anchorForm.Activate();

                EmitStatus("requesting", "Meminta izin notifikasi Windows 11 dari pengguna...", null);
                var status = await _listener.RequestAccessAsync().AsTask();
                await HandleAccessStatusTransitionAsync(status, true);
            }
            catch (Exception ex)
            {
                // 0x80070490 (Element not found) can occur when RequestAccessAsync has no CoreWindow or prompt cannot be shown
                if (ex.HResult == unchecked((int)0x80070490) && _listener != null)
                {
                    fallbackToCurrentStatus = true;
                }
                else
                {
                    HandleWinRtException("RequestAccessAsync", ex);
                }
            }
            finally
            {
                if (anchorForm != null)
                {
                    try
                    {
                        anchorForm.Close();
                        anchorForm.Dispose();
                    }
                    catch { }
                }
            }

            if (fallbackToCurrentStatus && _listener != null)
            {
                try
                {
                    var fallbackStatus = _listener.GetAccessStatus();
                    await HandleAccessStatusTransitionAsync(fallbackStatus, false);
                }
                catch (Exception ex)
                {
                    HandleWinRtException("GetAccessStatus", ex);
                }
            }
        }

        private async Task CheckAndStartAsync()
        {
            if (_listener == null) return;

            try
            {
                var status = _listener.GetAccessStatus();
                await HandleAccessStatusTransitionAsync(status, false);
            }
            catch (Exception ex)
            {
                HandleWinRtException("GetAccessStatus", ex);
            }
        }

        private async Task HandleAccessStatusTransitionAsync(
            UserNotificationListenerAccessStatus status,
            bool explicitRequest)
        {
            var previous = _lastAccessStatus;
            _lastAccessStatus = status;

            if (status == UserNotificationListenerAccessStatus.Allowed)
            {
                SubscribeListener();
                if (!_baselineCaptured)
                {
                    await CaptureBaselineAsync();
                }
                if (!_reconcileTimer.Enabled && !_isSuspended)
                {
                    _reconcileTimer.Start();
                }

                EmitStatus(
                    "allowed",
                    explicitRequest
                        ? "Izin notifikasi Windows 11 diberikan."
                        : "Listener notifikasi Windows 11 aktif.",
                    status.ToString());
                return;
            }

            UnsubscribeListener();
            _reconcileTimer.Stop();
            _baselineCaptured = false;
            lock (_stateLock)
            {
                _activeIds.Clear();
                _emittedIds.Clear();
            }
            _appVisualCache.Clear();

            if (previous == UserNotificationListenerAccessStatus.Allowed)
            {
                EmitStatus(
                    "revoked",
                    "Izin notifikasi dicabut melalui Windows Settings. Aktifkan kembali untuk melanjutkan.",
                    status.ToString());
                return;
            }

            if (status == UserNotificationListenerAccessStatus.Denied)
            {
                EmitStatus(
                    "denied",
                    "Izin notifikasi ditolak. Buka Settings > Privacy & security > Notifications untuk mengizinkan Aura V3.",
                    status.ToString());
            }
            else
            {
                EmitStatus(
                    "unspecified",
                    "Izin notifikasi belum diberikan. Klik 'Minta Izin Notifikasi' untuk memunculkan dialog izin Windows.",
                    status.ToString());
            }
        }

        private void SubscribeListener()
        {
            if (_listener == null || _subscribed) return;
            _listener.NotificationChanged += OnNotificationChanged;
            _subscribed = true;
        }

        private void UnsubscribeListener()
        {
            if (_listener == null || !_subscribed) return;
            try
            {
                _listener.NotificationChanged -= OnNotificationChanged;
            }
            catch { }
            _subscribed = false;
        }

        private void OnNotificationChanged(UserNotificationListener sender, UserNotificationChangedEventArgs args)
        {
            _uiContext.Post(async _ =>
            {
                if (_isSuspended) return;

                if (args.ChangeKind == UserNotificationChangedKind.Removed)
                {
                    bool removedKnown;
                    lock (_stateLock)
                    {
                        removedKnown = _activeIds.Remove(args.UserNotificationId);
                    }
                    if (removedKnown)
                    {
                        EmitJson(new Dictionary<string, object>
                        {
                            { "type", "notification_removed" },
                            { "id", "win-toast-" + args.UserNotificationId },
                            { "rawId", args.UserNotificationId }
                        });
                    }
                    return;
                }

                await ReconcileSafeAsync(true);
            }, null);
        }

        private async Task CaptureBaselineAsync()
        {
            if (_listener == null) return;

            var existing = await _listener.GetNotificationsAsync(NotificationKinds.Toast).AsTask();
            _baselineTime = DateTimeOffset.UtcNow;

            lock (_stateLock)
            {
                _activeIds.Clear();
                foreach (var n in existing)
                {
                    _activeIds[n.Id] = n.CreationTime;
                    _emittedIds.Add(n.Id);
                }
            }
            _baselineCaptured = true;
        }

        private async Task ReconcileSafeAsync(bool force)
        {
            if (_isSuspended || _isReconciling || _listener == null) return;
            if (!force && DateTimeOffset.UtcNow < _nextRetryAt) return;

            _isReconciling = true;
            try
            {
                var status = _listener.GetAccessStatus();
                if (status != UserNotificationListenerAccessStatus.Allowed)
                {
                    await HandleAccessStatusTransitionAsync(status, false);
                    return;
                }

                var current = await _listener.GetNotificationsAsync(NotificationKinds.Toast).AsTask();
                _consecutiveErrors = 0;
                _nextRetryAt = DateTimeOffset.MinValue;

                var currentMap = new Dictionary<uint, UserNotification>();
                foreach (var item in current)
                {
                    currentMap[item.Id] = item;
                }

                var added = new List<UserNotification>();
                var removedIds = new List<uint>();

                lock (_stateLock)
                {
                    foreach (var kv in currentMap)
                    {
                        if (!_activeIds.ContainsKey(kv.Key))
                        {
                            _activeIds[kv.Key] = kv.Value.CreationTime;
                            if (!_emittedIds.Contains(kv.Key) &&
                                kv.Value.CreationTime >= _baselineTime.AddSeconds(-2))
                            {
                                _emittedIds.Add(kv.Key);
                                added.Add(kv.Value);
                            }
                        }
                    }

                    var stale = _activeIds.Keys.Where(id => !currentMap.ContainsKey(id)).ToList();
                    foreach (var oldId in stale)
                    {
                        _activeIds.Remove(oldId);
                        removedIds.Add(oldId);
                    }

                    // Bound emitted ID cache
                    if (_emittedIds.Count > 500)
                    {
                        _emittedIds.Clear();
                        foreach (var id in _activeIds.Keys)
                        {
                            _emittedIds.Add(id);
                        }
                    }
                }

                foreach (var item in added.OrderBy(x => x.CreationTime))
                {
                    await EmitNotificationAsync(item);
                }

                foreach (var rid in removedIds)
                {
                    EmitJson(new Dictionary<string, object>
                    {
                        { "type", "notification_removed" },
                        { "id", "win-toast-" + rid },
                        { "rawId", rid }
                    });
                }
            }
            catch (Exception ex)
            {
                _consecutiveErrors++;
                int backoffSeconds = Math.Min(15, (int)Math.Pow(2, Math.Min(4, _consecutiveErrors)));
                _nextRetryAt = DateTimeOffset.UtcNow.AddSeconds(backoffSeconds);
                HandleWinRtException("ReconcileNotifications", ex);
            }
            finally
            {
                _isReconciling = false;
            }
        }

        private async Task<CachedAppVisual> ResolveAppVisualAsync(UserNotification notif, string cacheKey)
        {
            if (!string.IsNullOrWhiteSpace(cacheKey))
            {
                CachedAppVisual cached;
                if (_appVisualCache.TryGetValue(cacheKey, out cached))
                {
                    return cached;
                }
            }

            var visual = new CachedAppVisual();
            try
            {
                if (notif.AppInfo != null && notif.AppInfo.DisplayInfo != null)
                {
                    var logoRef = notif.AppInfo.DisplayInfo.GetLogo(new Windows.Foundation.Size(64, 64));
                    if (logoRef != null)
                    {
                        using (var winrtStream = await logoRef.OpenReadAsync().AsTask())
                        using (var netStream = winrtStream.AsStreamForRead())
                        using (var rawBmp = new Bitmap(netStream))
                        using (var scaled = new Bitmap(48, 48, PixelFormat.Format32bppArgb))
                        {
                            using (var g = Graphics.FromImage(scaled))
                            {
                                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                                g.DrawImage(rawBmp, 0, 0, 48, 48);
                            }

                            visual.AccentColor = ExtractAccentColorHex(scaled);

                            using (var ms = new MemoryStream())
                            {
                                scaled.Save(ms, ImageFormat.Png);
                                var bytes = ms.ToArray();
                                if (bytes.Length > 0 && bytes.Length <= 20480)
                                {
                                    visual.IconDataUrl = "data:image/png;base64," + Convert.ToBase64String(bytes);
                                }
                            }
                        }
                    }
                }
            }
            catch { }

            if (!string.IsNullOrWhiteSpace(cacheKey))
            {
                if (_appVisualCache.Count >= 150)
                {
                    _appVisualCache.Clear();
                }
                _appVisualCache[cacheKey] = visual;
            }

            return visual;
        }

        private static string ExtractAccentColorHex(Bitmap bmp)
        {
            long sumR = 0;
            long sumG = 0;
            long sumB = 0;
            long count = 0;

            for (int y = 0; y < bmp.Height; y += 2)
            {
                for (int x = 0; x < bmp.Width; x += 2)
                {
                    Color c = bmp.GetPixel(x, y);
                    if (c.A < 128) continue;

                    int max = Math.Max(c.R, Math.Max(c.G, c.B));
                    int min = Math.Min(c.R, Math.Min(c.G, c.B));
                    int delta = max - min;
                    // Skip near-black, near-white, and flat gray pixels
                    if (max < 45 || (min > 220 && delta < 25) || delta < 24) continue;

                    int weight = 1 + (delta / 32);
                    sumR += c.R * weight;
                    sumG += c.G * weight;
                    sumB += c.B * weight;
                    count += weight;
                }
            }

            if (count == 0) return null;

            int r = (int)Math.Min(255, Math.Max(0, sumR / count));
            int g = (int)Math.Min(255, Math.Max(0, sumG / count));
            int b = (int)Math.Min(255, Math.Max(0, sumB / count));
            return string.Format("#{0:X2}{1:X2}{2:X2}", r, g, b);
        }

        private async Task EmitNotificationAsync(UserNotification notif)
        {
            string appName = "Windows";
            string aumid = null;
            string packageFamilyName = null;
            try
            {
                if (notif.AppInfo != null)
                {
                    aumid = notif.AppInfo.AppUserModelId;
                    try
                    {
                        packageFamilyName = notif.AppInfo.PackageFamilyName;
                    }
                    catch { }
                    var display = notif.AppInfo.DisplayInfo != null
                        ? notif.AppInfo.DisplayInfo.DisplayName
                        : null;
                    if (!string.IsNullOrWhiteSpace(display))
                    {
                        appName = display.Trim();
                    }
                    else if (!string.IsNullOrWhiteSpace(aumid))
                    {
                        appName = aumid;
                    }
                }
            }
            catch { }

            string visualCacheKey = !string.IsNullOrWhiteSpace(aumid)
                ? aumid
                : (!string.IsNullOrWhiteSpace(packageFamilyName) ? packageFamilyName : appName);
            CachedAppVisual visual = await ResolveAppVisualAsync(notif, visualCacheKey);

            string title = appName;
            string body = string.Empty;

            try
            {
                var binding = notif.Notification != null && notif.Notification.Visual != null
                    ? notif.Notification.Visual.GetBinding(KnownNotificationBindings.ToastGeneric)
                    : null;

                if (binding != null)
                {
                    var lines = binding.GetTextElements()
                        .Select(t => t.Text)
                        .Where(t => !string.IsNullOrWhiteSpace(t))
                        .ToList();

                    if (lines.Count >= 1)
                    {
                        title = lines[0].Trim();
                    }
                    if (lines.Count >= 2)
                    {
                        body = string.Join("\n", lines.Skip(1)).Trim();
                    }
                }
            }
            catch { }

            var localTime = notif.CreationTime.ToLocalTime();

            var payload = new Dictionary<string, object>
            {
                { "type", "notification_added" },
                { "id", "win-toast-" + notif.Id },
                { "rawId", notif.Id },
                { "app", appName },
                { "aumid", aumid ?? string.Empty },
                { "packageIdentity", packageFamilyName ?? string.Empty },
                { "title", title },
                { "body", body },
                { "sender", title },
                { "timestamp", localTime.ToString("HH:mm") },
                { "creationTimeIso", notif.CreationTime.ToString("o") },
                { "category", "general" },
                { "source", "windows-native" }
            };

            if (!string.IsNullOrWhiteSpace(visual.IconDataUrl))
            {
                payload["icon"] = visual.IconDataUrl;
            }
            if (!string.IsNullOrWhiteSpace(visual.AccentColor))
            {
                payload["accentColor"] = visual.AccentColor;
            }

            EmitJson(payload);
        }

        private void OnPowerModeChanged(object sender, PowerModeChangedEventArgs e)
        {
            _uiContext.Post(async _ =>
            {
                if (e.Mode == PowerModes.Suspend)
                {
                    _isSuspended = true;
                    _reconcileTimer.Stop();
                    EmitStatus("suspended", "Sistem masuk mode tidur; listener dijeda.", null);
                }
                else if (e.Mode == PowerModes.Resume)
                {
                    _isSuspended = false;
                    EmitStatus("resuming", "Sistem aktif kembali; memulihkan listener...", null);
                    await Task.Delay(1500);
                    await CheckAndStartAsync();
                    await ReconcileSafeAsync(true);
                }
            }, null);
        }

        private void EmitCurrentStatusSnapshot()
        {
            if (_listener == null)
            {
                EmitStatus("unavailable", "Listener belum terinisialisasi.", null);
                return;
            }
            try
            {
                var status = _listener.GetAccessStatus();
                EmitStatus(status.ToString().ToLowerInvariant(), "Status izin saat ini: " + status, status.ToString());
            }
            catch (Exception ex)
            {
                HandleWinRtException("GetAccessStatus", ex);
            }
        }

        private void HandleWinRtException(string context, Exception ex)
        {
            int hresult = ex.HResult;
            // APPMODEL_ERROR_NO_PACKAGE = 0x80073D54 (-2147009196)
            if (hresult == unchecked((int)0x80073D54) ||
                ex.Message.IndexOf("package identity", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                _reconcileTimer.Stop();
                EmitStatus(
                    "no_package_identity",
                    "Proses tidak memiliki MSIX Package Identity (0x80073D54). Pasang paket MSIX dengan kapabilitas userNotificationListener.",
                    null,
                    hresult);
                return;
            }

            EmitStatus(
                "error",
                string.Format("{0} gagal: {1}", context, ex.Message),
                _lastAccessStatus.HasValue ? _lastAccessStatus.Value.ToString() : null,
                hresult);
        }

        private static void QueryWindowsFocusState(
            out string focusState,
            out bool focusSupported,
            out string focusMessage)
        {
            focusState = "unsupported";
            focusSupported = false;
            focusMessage = "Status Focus/DND Windows tidak tersedia pada sesi ini.";
            try
            {
                int quns;
                int hr = SHQueryUserNotificationState(out quns);
                if (hr != 0)
                {
                    return;
                }
                focusSupported = true;
                switch (quns)
                {
                    case 5: // QUNS_ACCEPTS_NOTIFICATIONS
                        focusState = "accepts";
                        focusMessage = "Windows menerima notifikasi (SHQueryUserNotificationState).";
                        break;
                    case 6: // QUNS_QUIET_TIME
                        focusState = "quiet_time";
                        focusMessage = "Windows Quiet Hours / Focus aktif — notifikasi ditahan.";
                        break;
                    case 4: // QUNS_PRESENTATION_MODE
                        focusState = "presentation_mode";
                        focusMessage = "Windows Presentation Mode aktif — notifikasi ditahan.";
                        break;
                    case 2: // QUNS_BUSY
                    case 3: // QUNS_RUNNING_D3D_FULL_SCREEN
                        focusState = "busy";
                        focusMessage = "Aplikasi layar penuh / sibuk terdeteksi.";
                        break;
                    default:
                        focusSupported = false;
                        focusState = "unsupported";
                        focusMessage = "Status notifikasi Windows tidak dikenali (" + quns + ").";
                        break;
                }
            }
            catch
            {
                focusSupported = false;
                focusState = "unsupported";
            }
        }

        private static void EmitStatus(string status, string message, string accessStatus, int? hresult = null)
        {
            string focusState;
            bool focusSupported;
            string focusMessage;
            QueryWindowsFocusState(out focusState, out focusSupported, out focusMessage);

            var dict = new Dictionary<string, object>
            {
                { "type", "status" },
                { "status", status },
                { "message", message },
                { "focusState", focusState },
                { "focusSupported", focusSupported },
                { "focusMessage", focusMessage },
                { "timestamp", DateTimeOffset.Now.ToString("o") }
            };
            if (!string.IsNullOrEmpty(accessStatus))
            {
                dict["accessStatus"] = accessStatus;
            }
            if (hresult.HasValue)
            {
                dict["hresult"] = string.Format("0x{0:X8}", hresult.Value);
            }
            EmitJson(dict);
        }

        private static void EmitJson(Dictionary<string, object> payload)
        {
            lock (StdOutLock)
            {
                StdOutWriter.WriteLine(Json.Serialize(payload));
            }
        }

        private async Task InitializeMediaManagerAsync()
        {
            try
            {
                _mediaManager = await GlobalSystemMediaTransportControlsSessionManager.RequestAsync().AsTask();
                if (_mediaManager != null)
                {
                    _mediaManager.CurrentSessionChanged += OnMediaSessionsChanged;
                    _mediaManager.SessionsChanged += OnMediaSessionsChanged;
                    AttachActiveMediaSession();
                    await EmitMediaSessionStateAsync();
                }
            }
            catch { }
        }

        private void OnMediaSessionsChanged(object sender, object args)
        {
            _uiContext.Post(async _ =>
            {
                AttachActiveMediaSession();
                await EmitMediaSessionStateAsync();
            }, null);
        }

        private void OnActiveMediaChanged(object sender, object args)
        {
            _uiContext.Post(async _ =>
            {
                await EmitMediaSessionStateAsync();
            }, null);
        }

        private void UnsubscribeActiveMediaSession()
        {
            if (_activeMediaSession != null && _mediaEventsSubscribed)
            {
                try
                {
                    _activeMediaSession.MediaPropertiesChanged -= OnActiveMediaChanged;
                    _activeMediaSession.PlaybackInfoChanged -= OnActiveMediaChanged;
                    _activeMediaSession.TimelinePropertiesChanged -= OnActiveMediaChanged;
                }
                catch { }
            }
            _mediaEventsSubscribed = false;
            _activeMediaSession = null;
        }

        private void AttachActiveMediaSession()
        {
            if (_mediaManager == null) return;

            GlobalSystemMediaTransportControlsSession nextSession = null;
            try
            {
                nextSession = _mediaManager.GetCurrentSession();
                if (nextSession == null)
                {
                    var sessions = _mediaManager.GetSessions();
                    if (sessions != null && sessions.Count > 0)
                    {
                        foreach (var s in sessions)
                        {
                            try
                            {
                                var info = s.GetPlaybackInfo();
                                if (info != null && info.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing)
                                {
                                    nextSession = s;
                                    break;
                                }
                            }
                            catch { }
                        }
                        if (nextSession == null)
                        {
                            nextSession = sessions[0];
                        }
                    }
                }
            }
            catch { }

            if (object.ReferenceEquals(nextSession, _activeMediaSession))
            {
                return;
            }

            UnsubscribeActiveMediaSession();
            _activeMediaSession = nextSession;
            if (_activeMediaSession != null)
            {
                try
                {
                    _activeMediaSession.MediaPropertiesChanged += OnActiveMediaChanged;
                    _activeMediaSession.PlaybackInfoChanged += OnActiveMediaChanged;
                    _activeMediaSession.TimelinePropertiesChanged += OnActiveMediaChanged;
                    _mediaEventsSubscribed = true;
                }
                catch { }
            }
        }

        private async Task<CachedAppVisual> ResolveMediaArtworkAsync(
            GlobalSystemMediaTransportControlsSessionMediaProperties props,
            string cacheKey)
        {
            CachedAppVisual cached;
            if (!string.IsNullOrWhiteSpace(cacheKey) &&
                _mediaArtworkCache.TryGetValue(cacheKey, out cached))
            {
                return cached;
            }

            var visual = new CachedAppVisual();
            try
            {
                if (props != null && props.Thumbnail != null)
                {
                    using (var winrtStream = await props.Thumbnail.OpenReadAsync().AsTask())
                    using (var netStream = winrtStream.AsStreamForRead())
                    using (var rawBmp = new Bitmap(netStream))
                    using (var scaled = new Bitmap(64, 64, PixelFormat.Format32bppArgb))
                    {
                        using (var g = Graphics.FromImage(scaled))
                        {
                            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                            g.DrawImage(rawBmp, 0, 0, 64, 64);
                        }

                        visual.AccentColor = ExtractAccentColorHex(scaled);

                        using (var ms = new MemoryStream())
                        {
                            scaled.Save(ms, ImageFormat.Png);
                            var bytes = ms.ToArray();
                            if (bytes.Length > 0 && bytes.Length <= 24576)
                            {
                                visual.IconDataUrl = "data:image/png;base64," + Convert.ToBase64String(bytes);
                            }
                        }
                    }
                }
            }
            catch { }

            if (!string.IsNullOrWhiteSpace(cacheKey))
            {
                if (_mediaArtworkCache.Count >= 60)
                {
                    _mediaArtworkCache.Clear();
                }
                _mediaArtworkCache[cacheKey] = visual;
            }
            return visual;
        }

        private async Task EmitMediaSessionStateAsync()
        {
            if (_mediaManager == null) return;

            int sessionsCount = 0;
            try
            {
                var sessions = _mediaManager.GetSessions();
                sessionsCount = sessions != null ? sessions.Count : 0;
            }
            catch { }

            if (_activeMediaSession == null)
            {
                AttachActiveMediaSession();
            }

            if (_activeMediaSession == null)
            {
                EmitJson(new Dictionary<string, object>
                {
                    { "type", "media_session_update" },
                    { "connected", false },
                    { "sessionsCount", sessionsCount }
                });
                return;
            }

            try
            {
                string sourceAppId = _activeMediaSession.SourceAppUserModelId ?? string.Empty;
                var props = await _activeMediaSession.TryGetMediaPropertiesAsync().AsTask();
                var playback = _activeMediaSession.GetPlaybackInfo();
                var timeline = _activeMediaSession.GetTimelineProperties();

                string title = props != null && !string.IsNullOrWhiteSpace(props.Title)
                    ? props.Title.Trim()
                    : "Media Aktif";
                string artist = props != null && !string.IsNullOrWhiteSpace(props.Artist)
                    ? props.Artist.Trim()
                    : string.Empty;

                bool isPlaying = playback != null &&
                    playback.PlaybackStatus == GlobalSystemMediaTransportControlsSessionPlaybackStatus.Playing;

                var controls = playback != null ? playback.Controls : null;
                bool canPlayPause = controls != null && (controls.IsPlayEnabled || controls.IsPauseEnabled);
                bool canNext = controls != null && controls.IsNextEnabled;
                bool canPrevious = controls != null && controls.IsPreviousEnabled;
                bool canSeek = controls != null && controls.IsPlaybackPositionEnabled;

                double durationSec = 0;
                double elapsedSec = 0;
                if (timeline != null)
                {
                    durationSec = Math.Max(0, (timeline.EndTime - timeline.StartTime).TotalSeconds);
                    var rawPos = (timeline.Position - timeline.StartTime).TotalSeconds;
                    if (isPlaying && timeline.LastUpdatedTime != DateTimeOffset.MinValue)
                    {
                        rawPos += Math.Max(0, (DateTimeOffset.UtcNow - timeline.LastUpdatedTime).TotalSeconds);
                    }
                    elapsedSec = durationSec > 0
                        ? Math.Max(0, Math.Min(durationSec, rawPos))
                        : Math.Max(0, rawPos);
                }

                string artKey = sourceAppId + "|" + title + "|" + artist;
                CachedAppVisual artwork = await ResolveMediaArtworkAsync(props, artKey);

                var payload = new Dictionary<string, object>
                {
                    { "type", "media_session_update" },
                    { "connected", true },
                    { "sourceAppId", sourceAppId },
                    { "title", title },
                    { "artist", artist },
                    { "playing", isPlaying },
                    { "elapsedSec", (int)Math.Round(elapsedSec) },
                    { "durationSec", (int)Math.Round(durationSec) },
                    { "sessionsCount", sessionsCount },
                    { "canPlayPause", canPlayPause },
                    { "canNext", canNext },
                    { "canPrevious", canPrevious },
                    { "canSeek", canSeek }
                };

                if (!string.IsNullOrWhiteSpace(artwork.IconDataUrl))
                {
                    payload["artworkUrl"] = artwork.IconDataUrl;
                }
                if (!string.IsNullOrWhiteSpace(artwork.AccentColor))
                {
                    payload["dominantColor"] = artwork.AccentColor;
                }

                EmitJson(payload);
            }
            catch
            {
                UnsubscribeActiveMediaSession();
                EmitJson(new Dictionary<string, object>
                {
                    { "type", "media_session_update" },
                    { "connected", false },
                    { "sessionsCount", 0 }
                });
            }
        }

        private async Task HandleJsonCommandAsync(string rawJson)
        {
            try
            {
                var obj = Json.DeserializeObject(rawJson) as Dictionary<string, object>;
                if (obj == null) return;

                object cmdObj;
                if (!obj.TryGetValue("cmd", out cmdObj)) return;
                string cmd = Convert.ToString(cmdObj);

                if (cmd == "media_control" && _activeMediaSession != null)
                {
                    object commandObj;
                    string command = obj.TryGetValue("command", out commandObj)
                        ? Convert.ToString(commandObj)
                        : string.Empty;

                    if (command == "play_pause")
                    {
                        await _activeMediaSession.TryTogglePlayPauseAsync().AsTask();
                    }
                    else if (command == "next")
                    {
                        await _activeMediaSession.TrySkipNextAsync().AsTask();
                    }
                    else if (command == "previous")
                    {
                        await _activeMediaSession.TrySkipPreviousAsync().AsTask();
                    }
                    else if (command == "seek")
                    {
                        object posObj;
                        if (obj.TryGetValue("positionSec", out posObj))
                        {
                            double posSec = Convert.ToDouble(posObj);
                            if (posSec >= 0)
                            {
                                var ticks = TimeSpan.FromSeconds(posSec).Ticks;
                                await _activeMediaSession.TryChangePlaybackPositionAsync(ticks).AsTask();
                            }
                        }
                    }

                    await Task.Delay(120);
                    await EmitMediaSessionStateAsync();
                }
            }
            catch { }
        }

        private void InitializeSystemProviders()
        {
            // 1. NetworkChange (Wi-Fi / Ethernet)
            try
            {
                NetworkChange.NetworkAvailabilityChanged += OnNetworkAvailabilityChanged;
                _networkAvailable = true;
            }
            catch
            {
                _networkAvailable = false;
            }

            // 2. USB Arrival / Removal via WM_DEVICECHANGE
            try
            {
                _usbForm = new UsbDeviceMonitorForm(OnUsbDeviceChanged);
                var unusedHandle = _usbForm.Handle;
                _usbAvailable = true;
            }
            catch
            {
                _usbAvailable = false;
            }

            // 3. Bluetooth Connected Devices Watcher
            try
            {
                var selector = BluetoothDevice.GetDeviceSelectorFromConnectionStatus(
                    BluetoothConnectionStatus.Connected);
                _btWatcher = DeviceInformation.CreateWatcher(selector);
                _btWatcher.Added += OnBluetoothDeviceAdded;
                _btWatcher.Removed += OnBluetoothDeviceRemoved;
                _btWatcher.EnumerationCompleted += OnBluetoothEnumerationCompleted;
                _btWatcher.Start();
                _bluetoothAvailable = true;
            }
            catch
            {
                _bluetoothAvailable = false;
            }

            // 4. Windows Core Audio Master Volume / Mute
            try
            {
                var enumerator = (IMMDeviceEnumerator)new MMDeviceEnumeratorCom();
                IMMDevice device;
                int hr = enumerator.GetDefaultAudioEndpoint(0, 1, out device);
                if (hr == 0 && device != null)
                {
                    object volObj;
                    var iid = typeof(IAudioEndpointVolume).GUID;
                    if (device.Activate(ref iid, 23, IntPtr.Zero, out volObj) == 0 && volObj != null)
                    {
                        _audioEndpoint = (IAudioEndpointVolume)volObj;
                        _audioCallback = new AudioVolumeCallback(OnAudioVolumeNotify);
                        _audioEndpoint.RegisterControlChangeNotify(_audioCallback);
                        _audioAvailable = true;
                    }
                }
            }
            catch
            {
                _audioAvailable = false;
            }

            EmitJson(new Dictionary<string, object>
            {
                { "type", "system_providers_status" },
                { "audio", _audioAvailable },
                { "bluetooth", _bluetoothAvailable },
                { "network", _networkAvailable },
                { "usb", _usbAvailable }
            });
        }

        private void OnNetworkAvailabilityChanged(object sender, NetworkAvailabilityEventArgs e)
        {
            _uiContext.Post(_ =>
            {
                string adapterLabel = "Koneksi Jaringan";
                try
                {
                    var active = NetworkInterface.GetAllNetworkInterfaces()
                        .FirstOrDefault(n =>
                            n.OperationalStatus == OperationalStatus.Up &&
                            (n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ||
                             n.NetworkInterfaceType == NetworkInterfaceType.Ethernet));
                    if (active != null)
                    {
                        adapterLabel = active.NetworkInterfaceType == NetworkInterfaceType.Wireless80211
                            ? "Wi-Fi: " + active.Name
                            : "Ethernet: " + active.Name;
                    }
                }
                catch { }

                EmitJson(new Dictionary<string, object>
                {
                    { "type", "system_event" },
                    { "provider", "network" },
                    { "kind", "network" },
                    { "title", e.IsAvailable ? "Jaringan Terhubung" : "Jaringan Terputus" },
                    { "subtitle", adapterLabel }
                });
            }, null);
        }

        private void OnUsbDeviceChanged(bool arrived)
        {
            _uiContext.Post(_ =>
            {
                EmitJson(new Dictionary<string, object>
                {
                    { "type", "system_event" },
                    { "provider", "usb" },
                    { "kind", "usb" },
                    { "title", arrived ? "Perangkat USB Terpasang" : "Perangkat USB Dilepas" },
                    { "subtitle", arrived ? "Perangkat USB baru terdeteksi" : "Perangkat USB telah dicabut" }
                });
            }, null);
        }

        private void OnBluetoothEnumerationCompleted(DeviceWatcher sender, object args)
        {
            _btEnumerationDone = true;
        }

        private void OnBluetoothDeviceAdded(DeviceWatcher sender, DeviceInformation info)
        {
            if (info == null) return;
            _btDevices[info.Id] = info.Name;
            if (!_btEnumerationDone) return;

            EmitJson(new Dictionary<string, object>
            {
                { "type", "system_event" },
                { "provider", "bluetooth" },
                { "kind", "bluetooth" },
                { "title", "Bluetooth Terhubung" },
                { "subtitle", string.IsNullOrWhiteSpace(info.Name) ? "Perangkat Bluetooth" : info.Name }
            });
        }

        private void OnBluetoothDeviceRemoved(DeviceWatcher sender, DeviceInformationUpdate info)
        {
            if (info == null) return;
            string name = "Perangkat Bluetooth";
            string stored;
            if (_btDevices.TryGetValue(info.Id, out stored) && !string.IsNullOrWhiteSpace(stored))
            {
                name = stored;
            }
            _btDevices.Remove(info.Id);
            if (!_btEnumerationDone) return;

            EmitJson(new Dictionary<string, object>
            {
                { "type", "system_event" },
                { "provider", "bluetooth" },
                { "kind", "bluetooth" },
                { "title", "Bluetooth Terputus" },
                { "subtitle", name }
            });
        }

        private void OnAudioVolumeNotify(float masterVolumeScalar, bool muted)
        {
            int pct = (int)Math.Round(Math.Max(0f, Math.Min(1f, masterVolumeScalar)) * 100f);
            EmitJson(new Dictionary<string, object>
            {
                { "type", "system_event" },
                { "provider", "audio" },
                { "kind", "audio" },
                { "title", muted ? "Audio Dibisukan" : "Volume Output" },
                { "subtitle", "Master Audio Windows" },
                { "percent", pct },
                { "muted", muted }
            });
        }

        private void Shutdown()
        {
            SystemEvents.PowerModeChanged -= OnPowerModeChanged;
            if (_networkAvailable)
            {
                try { NetworkChange.NetworkAvailabilityChanged -= OnNetworkAvailabilityChanged; } catch { }
            }
            if (_usbForm != null)
            {
                try { _usbForm.Dispose(); } catch { }
                _usbForm = null;
            }
            if (_btWatcher != null)
            {
                try { _btWatcher.Stop(); } catch { }
                _btWatcher = null;
            }
            if (_audioEndpoint != null && _audioCallback != null)
            {
                try { _audioEndpoint.UnregisterControlChangeNotify(_audioCallback); } catch { }
                _audioEndpoint = null;
            }
            if (_mediaManager != null)
            {
                try
                {
                    _mediaManager.CurrentSessionChanged -= OnMediaSessionsChanged;
                    _mediaManager.SessionsChanged -= OnMediaSessionsChanged;
                }
                catch { }
            }
            UnsubscribeActiveMediaSession();
            UnsubscribeListener();
            _reconcileTimer.Stop();
            _reconcileTimer.Dispose();
            ExitThread();
        }
    }

    internal sealed class UsbDeviceMonitorForm : Form
    {
        private const int WM_DEVICECHANGE = 0x0219;
        private const int DBT_DEVICEARRIVAL = 0x8000;
        private const int DBT_DEVICEREMOVECOMPLETE = 0x8004;
        private readonly Action<bool> _onChanged;

        public UsbDeviceMonitorForm(Action<bool> onChanged)
        {
            _onChanged = onChanged;
            ShowInTaskbar = false;
            FormBorderStyle = FormBorderStyle.None;
            Width = 0;
            Height = 0;
            Opacity = 0;
        }

        protected override void SetVisibleCore(bool value)
        {
            base.SetVisibleCore(false);
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WM_DEVICECHANGE)
            {
                int wParam = m.WParam.ToInt32();
                if (wParam == DBT_DEVICEARRIVAL)
                {
                    _onChanged(true);
                }
                else if (wParam == DBT_DEVICEREMOVECOMPLETE)
                {
                    _onChanged(false);
                }
            }
            base.WndProc(ref m);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct AUDIO_VOLUME_NOTIFICATION_DATA
    {
        public Guid guidEventContext;
        [MarshalAs(UnmanagedType.Bool)]
        public bool bMuted;
        public float fMasterVolume;
        public uint nChannels;
        public float afChannelVolumes;
    }

    [ComImport]
    [Guid("657804FA-D6AD-4496-8A60-352752AF4F89")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolumeCallback
    {
        void OnNotify(IntPtr pNotifyData);
    }

    internal sealed class AudioVolumeCallback : IAudioEndpointVolumeCallback
    {
        private readonly Action<float, bool> _handler;

        public AudioVolumeCallback(Action<float, bool> handler)
        {
            _handler = handler;
        }

        public void OnNotify(IntPtr pNotifyData)
        {
            if (pNotifyData == IntPtr.Zero) return;
            var data = (AUDIO_VOLUME_NOTIFICATION_DATA)Marshal.PtrToStructure(
                pNotifyData,
                typeof(AUDIO_VOLUME_NOTIFICATION_DATA));
            _handler(data.fMasterVolume, data.bMuted);
        }
    }

    [ComImport]
    [Guid("5CDF2C82-841E-4546-9722-0CF74078229A")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioEndpointVolume
    {
        int RegisterControlChangeNotify(IAudioEndpointVolumeCallback pNotify);
        int UnregisterControlChangeNotify(IAudioEndpointVolumeCallback pNotify);
    }

    [ComImport]
    [Guid("D666063F-1587-4E43-81F1-B948E807363F")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        int Activate(ref Guid iid, int dwClsCtx, IntPtr pActivationParams, [MarshalAs(UnmanagedType.IUnknown)] out object ppInterface);
    }

    [ComImport]
    [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6")]
    [InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        int EnumAudioEndpoints(int dataFlow, int dwStateMask, out IntPtr ppDevices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice ppEndpoint);
    }

    [ComImport]
    [Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumeratorCom
    {
    }

    internal static class WinRtAsyncExtensions
    {
        public static Task<T> AsTask<T>(this IAsyncOperation<T> op)
        {
            var tcs = new TaskCompletionSource<T>();
            op.Completed = (asyncInfo, asyncStatus) =>
            {
                try
                {
                    if (asyncStatus == AsyncStatus.Completed)
                    {
                        tcs.TrySetResult(asyncInfo.GetResults());
                    }
                    else if (asyncStatus == AsyncStatus.Canceled)
                    {
                        tcs.TrySetCanceled();
                    }
                    else
                    {
                        tcs.TrySetException(asyncInfo.ErrorCode ?? new COMException("WinRT async operation failed."));
                    }
                }
                catch (Exception ex)
                {
                    tcs.TrySetException(ex);
                }
            };
            return tcs.Task;
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            bool requestAccessOnStart = args.Any(a =>
                string.Equals(a, "--request-access", StringComparison.OrdinalIgnoreCase));

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new ConnectorApp(requestAccessOnStart));
        }
    }
}
