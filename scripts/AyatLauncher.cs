using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace AyatDesktop {
    internal static class Program {
        private const string StudioUrl = "http://127.0.0.1:3100";

        private static Dictionary<string, object> ReadStatus(string path) {
            try {
                var request = (HttpWebRequest)WebRequest.Create(StudioUrl + path);
                request.Proxy = null;
                request.AllowAutoRedirect = false;
                request.Timeout = 900;
                request.ReadWriteTimeout = 900;
                using (var response = (HttpWebResponse)request.GetResponse())
                using (var reader = new StreamReader(response.GetResponseStream())) {
                    if (response.StatusCode != HttpStatusCode.OK) return null;
                    return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                }
            } catch (WebException) { return null; }
              catch (IOException) { return null; }
              catch (ArgumentException) { return null; }
              catch (InvalidOperationException) { return null; }
        }

        private static bool IsReady() {
            var status = ReadStatus("/api/health/ready");
            object ok, phase, python, database;
            return status != null
                && status.TryGetValue("ok", out ok) && Object.Equals(ok, true)
                && status.TryGetValue("status", out phase) && Object.Equals(phase, "ready")
                && status.TryGetValue("pythonRuntimeHealthy", out python) && Object.Equals(python, true)
                && status.TryGetValue("dbIntegrity", out database) && Object.Equals(database, "ok");
        }

        private static bool IsStarting() {
            var status = ReadStatus("/api/health/live");
            object ok, phase;
            return status != null
                && status.TryGetValue("ok", out ok) && Object.Equals(ok, true)
                && status.TryGetValue("status", out phase) && Object.Equals(phase, "alive");
        }

        private static string FindEdge() {
            foreach (var folder in new[] {
                Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles,
                Environment.SpecialFolder.LocalApplicationData
            }) {
                var path = Path.Combine(Environment.GetFolderPath(folder), "Microsoft", "Edge", "Application", "msedge.exe");
                if (File.Exists(path)) return path;
            }
            return null;
        }

        private static Process StartGateway(string directory) {
            if (!File.Exists(Path.Combine(directory, "server.ts")) ||
                !File.Exists(Path.Combine(directory, "dist", "index.html")) ||
                !Directory.Exists(Path.Combine(directory, "node_modules", "tsx"))) {
                throw new InvalidOperationException(
                    "Studio files or dependencies are missing. Keep AYAT.exe in the project folder with the installed dependencies and run npm run build."
                );
            }
            var start = new ProcessStartInfo {
                FileName = "node.exe",
                Arguments = "--import tsx server.ts",
                WorkingDirectory = directory,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            start.EnvironmentVariables["PORT"] = "3100";
            start.EnvironmentVariables["NODE_ENV"] = "production";
            start.EnvironmentVariables["AYAT_LOOPBACK_ONLY"] = "1";
            start.EnvironmentVariables["AYAT_TLS"] = "off";
            return Process.Start(start);
        }

        private static string StudioUrlForMode(string[] args) {
            if (args.Length != 1) return StudioUrl;
            if (args[0] == "--mode=chat") return StudioUrl + "/?ayatMode=chat";
            if (args[0] == "--mode=talk") return StudioUrl + "/?ayatMode=talk";
            return StudioUrl;
        }

        [STAThread]
        private static int Main(string[] args) {
            if (args.Length == 1 && args[0] == "--check-ready") return IsReady() ? 0 : 1;
            string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "AYAT-Desktop");
            string log = Path.Combine(profile, "launcher.log");
            Process gateway = null;
            try {
                Directory.CreateDirectory(profile);
                string edge = FindEdge();
                if (edge == null) {
                    throw new InvalidOperationException("The desktop app window requires Microsoft Edge. Install or repair Edge, then open AYAT again.");
                }
                bool ready = IsReady();
                if (!ready && !IsStarting()) {
                    gateway = StartGateway(AppDomain.CurrentDomain.BaseDirectory);
                    if (gateway == null) throw new InvalidOperationException("Windows did not start the AYAT gateway.");
                    File.AppendAllText(log, DateTime.Now.ToString("o") + " Started gateway on port 3100." + Environment.NewLine);
                }

                var timer = Stopwatch.StartNew();
                while (!ready && timer.Elapsed < TimeSpan.FromSeconds(35)) {
                    if (gateway != null && gateway.HasExited) {
                        throw new InvalidOperationException("The AYAT gateway exited with code " + gateway.ExitCode + " before Studio was ready.");
                    }
                    ready = IsReady();
                    if (!ready) Thread.Sleep(300);
                }
                if (!ready) throw new TimeoutException("AYAT did not become ready within 35 seconds. Check that port 3100 is available and the Python runtime can start.");

                Process.Start(new ProcessStartInfo {
                    FileName = edge,
                    Arguments = "--app=" + StudioUrlForMode(args) + " --new-window --user-data-dir=\"" + profile + "\" --window-size=1280,800",
                    UseShellExecute = true
                });
                return 0;
            } catch (Exception ex) {
                try {
                    if (gateway != null && !gateway.HasExited) gateway.Kill();
                } catch (InvalidOperationException) { }
                  catch (System.ComponentModel.Win32Exception) { }
                try {
                    File.AppendAllText(log, DateTime.Now.ToString("o") + " " + ex + Environment.NewLine);
                } catch (IOException) { }
                  catch (UnauthorizedAccessException) { }
                MessageBox.Show(ex.Message + "\n\nLauncher log: " + log, "AYAT could not open",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            } finally {
                if (gateway != null) gateway.Dispose();
            }
        }
    }
}
