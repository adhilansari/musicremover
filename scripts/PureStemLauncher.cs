using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PureStemLauncher
{
    internal static class NativeMethods
    {
        [DllImport("shell32.dll", SetLastError = true)]
        internal static extern int SetCurrentProcessExplicitAppUserModelID([MarshalAs(UnmanagedType.LPWStr)] string AppID);

        [DllImport("user32.dll")]
        internal static extern bool SetProcessDPIAware();

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        internal static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll")]
        [return: MarshalAs(UnmanagedType.Bool)]
        internal static extern bool SetInformationJobObject(
            IntPtr hJob,
            int JobObjectInfoClass,
            IntPtr lpJobObjectInfo,
            uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        internal static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        internal static extern bool TerminateJobObject(IntPtr hJob, uint uExitCode);

        [DllImport("kernel32.dll", SetLastError = true)]
        [return: MarshalAs(UnmanagedType.Bool)]
        internal static extern bool CloseHandle(IntPtr hObject);

        internal const int JobObjectExtendedLimitInformation = 9;
        internal const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;

        [StructLayout(LayoutKind.Sequential)]
        internal struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }
    }

    internal sealed class BackendJob : IDisposable
    {
        private IntPtr _jobHandle;

        public BackendJob()
        {
            _jobHandle = NativeMethods.CreateJobObject(IntPtr.Zero, null);
            if (_jobHandle == IntPtr.Zero) return;

            var info = new NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = NativeMethods.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;

            int length = Marshal.SizeOf(typeof(NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION));
            IntPtr ptr = Marshal.AllocHGlobal(length);
            try
            {
                Marshal.StructureToPtr(info, ptr, false);
                NativeMethods.SetInformationJobObject(
                    _jobHandle,
                    NativeMethods.JobObjectExtendedLimitInformation,
                    ptr,
                    (uint)length);
            }
            finally
            {
                Marshal.FreeHGlobal(ptr);
            }
        }

        public void Attach(Process process)
        {
            if (_jobHandle != IntPtr.Zero && process != null && !process.HasExited)
            {
                try
                {
                    NativeMethods.AssignProcessToJobObject(_jobHandle, process.Handle);
                }
                catch { }
            }
        }

        public void TerminateAll()
        {
            if (_jobHandle != IntPtr.Zero)
            {
                try { NativeMethods.TerminateJobObject(_jobHandle, 0); } catch { }
            }
        }

        public void Dispose()
        {
            if (_jobHandle != IntPtr.Zero)
            {
                try { NativeMethods.CloseHandle(_jobHandle); } catch { }
                _jobHandle = IntPtr.Zero;
            }
        }
    }

    internal sealed class SplashForm : Form
    {
        private readonly Label _statusLabel;
        public event EventHandler CancelRequested;

        public SplashForm(Icon appIcon)
        {
            Text = "PureStem — Starting";
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(430, 215);
            BackColor = Color.FromArgb(248, 247, 252);
            ShowInTaskbar = false;
            if (appIcon != null) Icon = appIcon;

            var borderPanel = new Panel
            {
                Dock = DockStyle.Fill,
                Padding = new Padding(24),
                BackColor = Color.FromArgb(248, 247, 252)
            };
            borderPanel.Paint += delegate(object s, PaintEventArgs e)
            {
                using (var pen = new Pen(Color.FromArgb(196, 181, 253), 1.5f))
                {
                    e.Graphics.DrawRectangle(pen, 0, 0, borderPanel.Width - 1, borderPanel.Height - 1);
                }
            };
            Controls.Add(borderPanel);

            var pic = new PictureBox
            {
                Size = new Size(52, 52),
                Location = new Point(26, 26),
                SizeMode = PictureBoxSizeMode.Zoom
            };
            if (appIcon != null)
            {
                try { pic.Image = new Icon(appIcon, 64, 64).ToBitmap(); } catch { }
            }
            borderPanel.Controls.Add(pic);

            var title = new Label
            {
                Text = "PureStem",
                Font = new Font("Segoe UI", 18f, FontStyle.Bold),
                ForeColor = Color.FromArgb(24, 24, 27),
                AutoSize = true,
                Location = new Point(92, 24)
            };
            borderPanel.Controls.Add(title);

            var subtitle = new Label
            {
                Text = "Instrument-Free Voice Player",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(109, 40, 217),
                AutoSize = true,
                Location = new Point(94, 58)
            };
            borderPanel.Controls.Add(subtitle);

            _statusLabel = new Label
            {
                Text = "Starting local AI audio engine...",
                Font = new Font("Segoe UI", 9.5f, FontStyle.Regular),
                ForeColor = Color.FromArgb(82, 82, 91),
                AutoSize = false,
                Size = new Size(378, 24),
                Location = new Point(26, 106)
            };
            borderPanel.Controls.Add(_statusLabel);

            var progress = new ProgressBar
            {
                Style = ProgressBarStyle.Marquee,
                MarqueeAnimationSpeed = 24,
                Size = new Size(378, 10),
                Location = new Point(26, 136)
            };
            borderPanel.Controls.Add(progress);

            var cancelBtn = new Button
            {
                Text = "Cancel",
                Font = new Font("Segoe UI", 8.5f),
                FlatStyle = FlatStyle.Flat,
                ForeColor = Color.FromArgb(100, 116, 139),
                BackColor = Color.White,
                Size = new Size(76, 28),
                Location = new Point(328, 166),
                Cursor = Cursors.Hand
            };
            cancelBtn.FlatAppearance.BorderColor = Color.FromArgb(226, 232, 240);
            cancelBtn.Click += delegate
            {
                if (CancelRequested != null) CancelRequested(this, EventArgs.Empty);
            };
            borderPanel.Controls.Add(cancelBtn);
        }

        public void SetStatus(string text)
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                try { BeginInvoke(new Action<string>(SetStatus), text); } catch { }
                return;
            }
            _statusLabel.Text = text;
        }
    }

    internal sealed class DesktopAppContext : ApplicationContext
    {
        private readonly string _baseDir;
        private readonly string _dataDir;
        private readonly string _logFile;
        private readonly object _logLock = new object();
        private readonly Icon _appIcon;
        private readonly EventWaitHandle _activateEvent;
        private readonly ManualResetEvent _shutdownSignal = new ManualResetEvent(false);

        private BackendJob _job;
        private Process _backendProcess;
        private Process _fallbackBrowserProcess;
        private SplashForm _splash;
        private Form _mainForm;
        private WebView2 _webView;
        private NotifyIcon _trayIcon;
        private string _baseUrl;
        private volatile bool _isShuttingDown;
        private volatile bool _closingSplashInternally;

        public DesktopAppContext(EventWaitHandle activateEvent)
        {
            _activateEvent = activateEvent;
            _baseDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            _dataDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "PureStem");
            string logDir = Path.Combine(_dataDir, "logs");
            Directory.CreateDirectory(logDir);
            _logFile = Path.Combine(logDir, "backend.log");

            string iconPath = Path.Combine(_baseDir, "PureStem.ico");
            if (File.Exists(iconPath))
            {
                try { _appIcon = new Icon(iconPath); } catch { }
            }
            if (_appIcon == null)
            {
                try { _appIcon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            }

            StartActivationListener();
            LaunchApp();
        }

        private void StartActivationListener()
        {
            var t = new Thread(delegate()
            {
                WaitHandle[] handles = new WaitHandle[] { _activateEvent, _shutdownSignal };
                while (!_isShuttingDown)
                {
                    int idx = WaitHandle.WaitAny(handles);
                    if (idx == 0 && !_isShuttingDown)
                    {
                        RestoreMainWindow();
                    }
                    else
                    {
                        break;
                    }
                }
            });
            t.IsBackground = true;
            t.Start();
        }

        private void RestoreMainWindow()
        {
            if (_mainForm == null || _mainForm.IsDisposed) return;
            try
            {
                _mainForm.BeginInvoke(new Action(delegate()
                {
                    if (_mainForm.IsDisposed) return;
                    if (!_mainForm.Visible) _mainForm.Show();
                    if (_mainForm.WindowState == FormWindowState.Minimized)
                    {
                        _mainForm.WindowState = FormWindowState.Normal;
                    }
                    _mainForm.Activate();
                }));
            }
            catch { }
        }

        private void LaunchApp()
        {
            string pythonExe = Path.Combine(_baseDir, "python", "python.exe");
            if (!File.Exists(pythonExe))
            {
                MessageBox.Show(
                    "PureStem could not find its embedded AI runtime:\n" + pythonExe + "\n\nPlease reinstall PureStem.",
                    "PureStem Startup Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                ShutdownAndExit();
                return;
            }

            _splash = new SplashForm(_appIcon);
            _splash.CancelRequested += delegate { ShutdownAndExit(); };
            _splash.FormClosed += delegate
            {
                if (!_closingSplashInternally && !_isShuttingDown) ShutdownAndExit();
            };
            _splash.Show();

            int port = FindFreePort(18420);
            _baseUrl = "http://127.0.0.1:" + port;

            try
            {
                File.WriteAllText(_logFile, "=== PureStem Desktop Engine Log (" + DateTime.Now.ToString("s") + ") ===" + Environment.NewLine);
            }
            catch { }

            string tmpDir = Path.Combine(_dataDir, "tmp_jobs");
            Directory.CreateDirectory(tmpDir);

            string binDir = Path.Combine(_baseDir, "bin");
            string scriptsDir = Path.Combine(_baseDir, "python", "Scripts");
            string webDir = Path.Combine(_baseDir, "web");
            string hfCache = Path.Combine(_baseDir, "cache", "huggingface");
            string torchCache = Path.Combine(_baseDir, "cache", "torch");

            var psi = new ProcessStartInfo
            {
                FileName = pythonExe,
                Arguments = "-m uvicorn backend.app:app --host 127.0.0.1 --port " + port,
                WorkingDirectory = _baseDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                WindowStyle = ProcessWindowStyle.Hidden,
                RedirectStandardOutput = true,
                RedirectStandardError = true
            };

            string currentPath = Environment.GetEnvironmentVariable("PATH") ?? "";
            psi.EnvironmentVariables["PATH"] = binDir + ";" + Path.Combine(_baseDir, "python") + ";" + scriptsDir + ";" + currentPath;
            psi.EnvironmentVariables["PYTHONNOUSERSITE"] = "1";
            psi.EnvironmentVariables["PYTHONUNBUFFERED"] = "1";
            psi.EnvironmentVariables["HF_HOME"] = hfCache;
            psi.EnvironmentVariables["TORCH_HOME"] = torchCache;
            psi.EnvironmentVariables["PURESTEM_STATIC_DIR"] = webDir;
            psi.EnvironmentVariables["PURESTEM_TEMP_DIR"] = tmpDir;
            psi.EnvironmentVariables["PURESTEM_DATA_DIR"] = _dataDir;

            _job = new BackendJob();
            _backendProcess = new Process { StartInfo = psi, EnableRaisingEvents = true };
            _backendProcess.OutputDataReceived += delegate(object s, DataReceivedEventArgs e)
            {
                if (!string.IsNullOrEmpty(e.Data)) AppendLog(e.Data);
            };
            _backendProcess.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
            {
                if (!string.IsNullOrEmpty(e.Data)) AppendLog(e.Data);
            };

            try
            {
                _backendProcess.Start();
                _job.Attach(_backendProcess);
                _backendProcess.BeginOutputReadLine();
                _backendProcess.BeginErrorReadLine();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "Failed to launch PureStem AI engine:\n" + ex.Message,
                    "PureStem Startup Error",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Error);
                ShutdownAndExit();
                return;
            }

            var bootThread = new Thread(delegate()
            {
                bool ready = WaitForHealth(_baseUrl + "/api/health", _backendProcess, 60);
                if (_isShuttingDown) return;

                if (!ready)
                {
                    InvokeOnUi(delegate()
                    {
                        ShowStartupFailure();
                        ShutdownAndExit();
                    });
                    return;
                }

                InvokeOnUi(delegate()
                {
                    if (_isShuttingDown) return;
                    if (_splash != null && !_splash.IsDisposed) _splash.SetStatus("Opening PureStem window...");
                    InitializeMainWindow();
                });
            });
            bootThread.IsBackground = true;
            bootThread.Start();
        }

        private void InvokeOnUi(Action action)
        {
            if (_splash != null && !_splash.IsDisposed && _splash.IsHandleCreated)
            {
                try { _splash.BeginInvoke(action); return; } catch { }
            }
            if (_mainForm != null && !_mainForm.IsDisposed && _mainForm.IsHandleCreated)
            {
                try { _mainForm.BeginInvoke(action); } catch { }
            }
        }

        private void SetupTrayIcon()
        {
            var menu = new ContextMenuStrip();
            menu.Items.Add("Open PureStem", null, delegate { RestoreMainWindow(); });
            menu.Items.Add("Open Data & Cookies Folder", null, delegate
            {
                try
                {
                    Directory.CreateDirectory(_dataDir);
                    Process.Start(new ProcessStartInfo { FileName = _dataDir, UseShellExecute = true });
                }
                catch { }
            });
            menu.Items.Add("View Engine Log", null, delegate
            {
                try
                {
                    if (File.Exists(_logFile))
                    {
                        Process.Start(new ProcessStartInfo { FileName = _logFile, UseShellExecute = true });
                    }
                }
                catch { }
            });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Quit PureStem", null, delegate { ShutdownAndExit(); });

            _trayIcon = new NotifyIcon
            {
                Icon = _appIcon ?? SystemIcons.Application,
                Text = "PureStem — Local AI Voice Player",
                ContextMenuStrip = menu,
                Visible = true
            };
            _trayIcon.DoubleClick += delegate { RestoreMainWindow(); };
        }

        private async void InitializeMainWindow()
        {
            SetupTrayIcon();

            _mainForm = new Form
            {
                Text = "PureStem",
                StartPosition = FormStartPosition.CenterScreen,
                Size = new Size(1280, 840),
                MinimumSize = new Size(860, 600),
                BackColor = Color.FromArgb(248, 247, 252)
            };
            if (_appIcon != null) _mainForm.Icon = _appIcon;

            _mainForm.FormClosing += delegate
            {
                TerminateBackendNow();
            };
            _mainForm.FormClosed += delegate
            {
                ShutdownAndExit();
            };

            _webView = new WebView2
            {
                Dock = DockStyle.Fill
            };
            _mainForm.Controls.Add(_webView);

            try
            {
                string wv2Data = Path.Combine(_dataDir, "WebView2Data");
                Directory.CreateDirectory(wv2Data);
                var env = await CoreWebView2Environment.CreateAsync(null, wv2Data);
                await _webView.EnsureCoreWebView2Async(env);

                _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
                _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;
                _webView.CoreWebView2.Settings.IsZoomControlEnabled = true;

                _webView.CoreWebView2.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e)
                {
                    if (!string.IsNullOrEmpty(e.Uri) && !e.Uri.StartsWith(_baseUrl, StringComparison.OrdinalIgnoreCase))
                    {
                        e.Handled = true;
                        try
                        {
                            Process.Start(new ProcessStartInfo { FileName = e.Uri, UseShellExecute = true });
                        }
                        catch { }
                    }
                };

                _webView.CoreWebView2.NavigationCompleted += delegate
                {
                    CloseSplash();
                };

                _webView.CoreWebView2.Navigate(_baseUrl);
                _mainForm.Show();
                _mainForm.Activate();
                CloseSplash();
            }
            catch (Exception ex)
            {
                AppendLog("[Launcher] WebView2 unavailable (" + ex.Message + "), falling back to isolated app browser.");
                try
                {
                    _mainForm.Hide();
                    _mainForm.Dispose();
                    _mainForm = null;
                }
                catch { }
                LaunchIsolatedBrowserFallback();
            }
        }

        private void CloseSplash()
        {
            if (_splash != null && !_splash.IsDisposed)
            {
                _closingSplashInternally = true;
                try
                {
                    _splash.Hide();
                    _splash.Close();
                    _splash.Dispose();
                }
                catch { }
                _splash = null;
            }
        }

        private void LaunchIsolatedBrowserFallback()
        {
            CloseSplash();
            string browser = FindAppBrowser();
            if (browser != null)
            {
                string profileDir = Path.Combine(_dataDir, "AppProfile");
                Directory.CreateDirectory(profileDir);
                var bPsi = new ProcessStartInfo
                {
                    FileName = browser,
                    Arguments = "--app=" + _baseUrl + " --user-data-dir=\"" + profileDir + "\" --no-first-run --no-default-browser-check",
                    UseShellExecute = false
                };
                _fallbackBrowserProcess = Process.Start(bPsi);
                if (_fallbackBrowserProcess != null)
                {
                    var watchThread = new Thread(delegate()
                    {
                        try { _fallbackBrowserProcess.WaitForExit(); } catch { }
                        if (!_isShuttingDown)
                        {
                            ShutdownAndExit();
                        }
                    });
                    watchThread.IsBackground = true;
                    watchThread.Start();
                    return;
                }
            }

            Process.Start(new ProcessStartInfo { FileName = _baseUrl, UseShellExecute = true });
        }

        private void ShowStartupFailure()
        {
            CloseSplash();
            string tail = ReadLogTail(15);
            string msg = "PureStem AI audio engine failed to start.\n\nLog file:\n" + _logFile;
            if (!string.IsNullOrEmpty(tail))
            {
                msg += "\n\nRecent log output:\n" + tail;
            }
            MessageBox.Show(msg, "PureStem Startup Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }

        private string ReadLogTail(int maxLines)
        {
            try
            {
                if (!File.Exists(_logFile)) return "";
                string[] lines = File.ReadAllLines(_logFile);
                int start = Math.Max(0, lines.Length - maxLines);
                var sb = new StringBuilder();
                for (int i = start; i < lines.Length; i++)
                {
                    sb.AppendLine(lines[i]);
                }
                return sb.ToString().Trim();
            }
            catch
            {
                return "";
            }
        }

        private void AppendLog(string line)
        {
            lock (_logLock)
            {
                try
                {
                    File.AppendAllText(_logFile, line + Environment.NewLine);
                }
                catch { }
            }
        }

        private void TerminateBackendNow()
        {
            if (_backendProcess != null)
            {
                try
                {
                    if (!_backendProcess.HasExited)
                    {
                        _backendProcess.Kill();
                    }
                }
                catch { }
                try { _backendProcess.Dispose(); } catch { }
                _backendProcess = null;
            }

            if (_job != null)
            {
                _job.TerminateAll();
                _job.Dispose();
                _job = null;
            }
        }

        private void ShutdownAndExit()
        {
            if (_isShuttingDown) return;
            _isShuttingDown = true;
            try { _shutdownSignal.Set(); } catch { }

            TerminateBackendNow();
            CloseSplash();

            if (_trayIcon != null)
            {
                try
                {
                    _trayIcon.Visible = false;
                    _trayIcon.Dispose();
                }
                catch { }
                _trayIcon = null;
            }

            if (_mainForm != null && !_mainForm.IsDisposed)
            {
                try { _mainForm.Close(); } catch { }
            }

            try { ExitThread(); } catch { }
            Environment.Exit(0);
        }

        private static int FindFreePort(int startPort)
        {
            for (int port = startPort; port < startPort + 50; port++)
            {
                try
                {
                    var listener = new TcpListener(IPAddress.Loopback, port);
                    listener.Start();
                    listener.Stop();
                    return port;
                }
                catch { }
            }
            return startPort;
        }

        private static bool WaitForHealth(string url, Process proc, int timeoutSec)
        {
            DateTime deadline = DateTime.UtcNow.AddSeconds(timeoutSec);
            while (DateTime.UtcNow < deadline)
            {
                try
                {
                    if (proc == null || proc.HasExited) return false;
                }
                catch { return false; }

                try
                {
                    var req = (HttpWebRequest)WebRequest.Create(url);
                    req.Timeout = 1500;
                    using (var resp = (HttpWebResponse)req.GetResponse())
                    {
                        if ((int)resp.StatusCode < 500) return true;
                    }
                }
                catch { }
                Thread.Sleep(400);
            }
            return false;
        }

        private static string FindAppBrowser()
        {
            string[] candidates = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };
            foreach (string c in candidates)
            {
                if (File.Exists(c)) return c;
            }
            return null;
        }
    }

    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            try { NativeMethods.SetProcessDPIAware(); } catch { }
            try { NativeMethods.SetCurrentProcessExplicitAppUserModelID("PureStem.Desktop.App"); } catch { }

            bool createdNew;
            using (var mutex = new Mutex(true, @"Local\PureStemSingleInstanceMutex", out createdNew))
            using (var activateEvent = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\PureStemActivateWindowEvent"))
            {
                if (!createdNew)
                {
                    try { activateEvent.Set(); } catch { }
                    return;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new DesktopAppContext(activateEvent));
            }
        }
    }
}
