using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Security.Cryptography.X509Certificates;
using System.Threading;

namespace AyatDesktop {
    internal static class Program {
        private const string Port = "3100";

        private static string DetectActiveUrl() {
            ServicePointManager.SecurityProtocol = SecurityProtocolType.Tls12 | SecurityProtocolType.Tls11 | SecurityProtocolType.Tls;
            ServicePointManager.ServerCertificateValidationCallback =
                delegate(object s, X509Certificate cert, X509Chain chain, SslPolicyErrors err) { return true; };

            foreach (var baseUrl in new[] { "https://127.0.0.1:" + Port, "http://127.0.0.1:" + Port }) {
                try {
                    var req = (HttpWebRequest)WebRequest.Create(baseUrl + "/api/health/live");
                    req.Proxy = null;
                    req.Timeout = 1000;
                    using (var resp = (HttpWebResponse)req.GetResponse()) {
                        if ((int)resp.StatusCode == 200) return baseUrl;
                    }
                } catch {
                    // Try next protocol
                }
            }
            return null;
        }

        private static string FindEdge() {
            string[] candidates = new[] {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Microsoft", "Edge", "Application", "msedge.exe")
            };
            foreach (var c in candidates) {
                if (File.Exists(c)) return c;
            }
            return null;
        }

        [STAThread]
        private static void Main() {
            string appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            string profileDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AYAT-Desktop");
            Directory.CreateDirectory(profileDir);
            string logPath = Path.Combine(profileDir, "launcher.log");

            string targetUrl = DetectActiveUrl();
            if (targetUrl == null) {
                string tsxCmd = Path.Combine(appDir, "node_modules", ".bin", "tsx.cmd");
                string cmdArg = File.Exists(tsxCmd)
                    ? "/c \"\"" + tsxCmd + "\" server.ts > \"" + Path.Combine(profileDir, "server.log") + "\" 2>&1\""
                    : "/c \"npm start > \"" + Path.Combine(profileDir, "server.log") + "\" 2>&1\"";

                var serverPsi = new ProcessStartInfo {
                    FileName = "cmd.exe",
                    Arguments = cmdArg,
                    WorkingDirectory = appDir,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                serverPsi.EnvironmentVariables["PORT"] = Port;
                serverPsi.EnvironmentVariables["NODE_ENV"] = "production";
                try {
                    Process.Start(serverPsi);
                    File.WriteAllText(logPath, DateTime.Now.ToString("o") + " Started AYAT server on port " + Port + Environment.NewLine);
                } catch (Exception ex) {
                    File.WriteAllText(logPath, DateTime.Now.ToString("o") + " Server start error: " + ex + Environment.NewLine);
                }

                for (int i = 0; i < 60; i++) {
                    targetUrl = DetectActiveUrl();
                    if (targetUrl != null) break;
                    Thread.Sleep(500);
                }
            }

            if (targetUrl == null) {
                targetUrl = "https://127.0.0.1:" + Port;
            }

            string edge = FindEdge();
            if (!string.IsNullOrEmpty(edge)) {
                var uiPsi = new ProcessStartInfo {
                    FileName = edge,
                    Arguments = "--app=" + targetUrl + " --new-window --user-data-dir=\"" + profileDir + "\" --ignore-certificate-errors --window-size=1600,950 --start-maximized",
                    UseShellExecute = true
                };
                Process.Start(uiPsi);
            } else {
                Process.Start(new ProcessStartInfo(targetUrl) { UseShellExecute = true });
            }
        }
    }
}
