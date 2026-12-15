"""Install rehearsal: runs the real deploy scripts end to end in a sandbox (Git Bash on Windows, bash on Linux).

    venv/Scripts/python.exe deploy/test_install_rehearsal.py      (from the repo root)

System commands that need root or a real server (systemctl, nginx, curl to the service, Postgres) are stand-ins
that log what they were asked to do. Everything else is real: the package build, unpacking, settings creation,
Django migrate/seed/collectstatic/check against a sandbox database, release switching, the health-check
fallback, rollback, and the nginx site file.
"""
import json
import re
import os
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
BASH = r"C:\Program Files\Git\bin\bash.exe" if os.name == "nt" else "/bin/bash"
VENV_PY = REPO / ("venv/Scripts/python.exe" if os.name == "nt" else "venv/bin/python")


def posix(p):
    """A path Git Bash understands (C:/x works in both bash and Windows programs)."""
    return str(p).replace("\\", "/")


def msys(p):
    """The /c/... form: GNU tar reads "C:..." as a remote host, and PATH splits on ':'."""
    p = posix(p)
    return "/" + p[0].lower() + p[2:] if os.name == "nt" and p[1:3] == ":/" else p


def stub(path, body):
    path.write_text("#!/usr/bin/env bash\n" + body + "\n", encoding="utf-8", newline="\n")
    path.chmod(0o755)


class InstallRehearsal(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp(prefix="vigil-rehearsal-"))
        env = dict(os.environ, VIGIL_ALLOW_DIRTY="1", MSYS="winsymlinks:nativestrict")
        out = subprocess.run([BASH, posix(REPO / "deploy/build.sh")], cwd=REPO, env=env,
                             capture_output=True, text=True, timeout=600)
        assert out.returncode == 0, out.stdout + out.stderr
        cls.pkg = sorted((REPO / "dist-server").glob("vigil-*.tar.gz"), key=os.path.getmtime)[-1]

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def setUp(self):
        self.box = Path(tempfile.mkdtemp(dir=self.tmp))
        self.bin = self.box / "bin"
        self.bin.mkdir()
        self.log = self.box / "calls.log"
        lg = posix(self.log)
        stub(self.bin / "systemctl", f'echo "systemctl $*" >> "{lg}"')
        stub(self.bin / "nginx", f'echo "nginx $*" >> "{lg}"; [ -f "{posix(self.box)}/nginx_fails" ] && exit 1; exit 0')
        # The API health check answers unless the test says this build is broken
        stub(self.bin / "curl", f'echo "curl $*" >> "{lg}"; [ -f "{posix(self.box)}/api_down" ] && exit 7; exit 0')
        stub(self.bin / "sleep", "exit 0")
        # The server's Python: the repo venv, on a sandbox SQLite database instead of Postgres; pip is a no-op
        db = posix(self.box / "db.sqlite3")
        stub(self.bin / "python3", f'if [ "$1" = -m ] && [ "$2" = pip ]; then exit 0; fi\n'
                                    f'unset DATABASE_URL; export SQLITE_PATH="{db}"; exec "{posix(VENV_PY)}" "$@"')
        root = self.box / "opt/vigil"
        (root / "venv/bin").mkdir(parents=True)
        shutil.copy(self.bin / "python3", root / "venv/bin/python")
        self.root, self.etc, self.nginx = root, self.box / "etc/vigil", self.box / "etc/nginx"

    def run_sh(self, script, *args, extra=None):
        env = dict(os.environ, MSYS="winsymlinks:nativestrict", VIGIL_REHEARSAL="1", VIGIL_SKIP_APT="1",
                   VIGIL_SKIP_CERT="1", VIGIL_ROOT=posix(self.root), VIGIL_ETC=posix(self.etc),
                   VIGIL_DATA=posix(self.box / "var/lib/vigil"), VIGIL_BACKUPS=posix(self.box / "backups"),
                   VIGIL_SYSTEMD=posix(self.box / "systemd"), VIGIL_NGINX=posix(self.nginx))
        env.update(extra or {})
        # PATH entries are ':'-separated, so the stand-ins folder needs the /c/... form on Windows
        stub_dir = msys(self.bin)
        cmd = f'export PATH="{stub_dir}:$PATH"; exec bash "$@"'
        return subprocess.run([BASH, "-c", cmd, "_", posix(script), *map(str, args)], env=env,
                              capture_output=True, text=True, timeout=900)

    def install(self, pkg=None, **extra):
        return self.run_sh(REPO / "deploy/install.sh", msys(pkg or self.pkg), "vigil.example.org", extra=extra)

    def copy_as_build(self, name):
        """The same package under another build id (stands in for a newer release)."""
        out = self.box / f"{name}.tar.gz"
        stage = self.box / f"stage-{name}"
        with tarfile.open(self.pkg) as t:
            t.extractall(stage, filter="data")
        info = json.loads((stage / "BUILD_INFO.json").read_text())
        info["build"] = name
        (stage / "BUILD_INFO.json").write_text(json.dumps(info))
        with tarfile.open(out, "w:gz") as t:
            t.add(stage, arcname=".")
        return out

    def current(self):
        return Path(os.readlink(self.root / "current")).name

    # ---------------------------------------------------------------- scenarios

    def test_package_holds_no_secrets_and_a_same_address_site(self):
        with tarfile.open(self.pkg) as t:
            names = t.getnames()
            web_js = [n for n in names if n.startswith("./web/assets/") and n.endswith(".js")]
            js = "".join(t.extractfile(n).read().decode("utf-8", "ignore") for n in web_js)
        self.assertIn("./web/index.html", names)
        self.assertIn("./backend/manage.py", names)
        self.assertIn("./deploy/install.sh", names)
        self.assertFalse([n for n in names if n.endswith((".env", ".sqlite3", ".pem", ".key"))])
        self.assertNotIn("onrender.com", js)   # the site talks to the API on its own address

    def test_fresh_install_goes_live_private(self):
        r = self.install()
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        build = json.loads(tarfile.open(self.pkg).extractfile("./BUILD_INFO.json").read())["build"]
        self.assertEqual(self.current(), build)
        env = (self.etc / "vigil.env").read_text()
        self.assertRegex(env, r"SECRET_KEY=\S{40,}")
        self.assertIn("ALLOWED_HOSTS=vigil.example.org", env)
        self.assertIn("DATABASE_URL=postgres://vigil:", env)
        self.assertRegex(env, r"VIGIL_RECEIPT_KEY=[0-9a-f]{64}\n")      # Receipts have their own key
        self.assertEqual(env.count("VIGIL_RECEIPTS_PATH="), 1)
        site = (self.nginx / "sites-available/vigil").read_text()
        self.assertIn("server_name vigil.example.org;", site)
        self.assertIn("auth_basic", site)                       # private until the owner opens it
        for ph in ("__SITE_DOMAIN__", "__ROOT__", "__PORT__", "__GATE__"):
            self.assertNotIn(ph, site.split("\n", 2)[2])        # every placeholder filled
        self.assertIn("location /media/ { return 404; }", site)  # patient files never served from disk
        self.assertIn("Private preview login: user 'owner'", r.stdout)
        unit = (self.box / "systemd/vigil-api.service").read_text()
        self.assertIn("-b 127.0.0.1 -p 18800", unit)
        self.assertIn("restart vigil-api", self.log.read_text())
        self.assertTrue((self.root / "static/admin").is_dir())    # collectstatic ran
        self.assertTrue((self.box / "db.sqlite3").exists())      # migrate ran

    def test_update_keeps_settings_and_records_previous(self):
        self.assertEqual(self.install().returncode, 0)
        first = self.current()
        secret = (self.etc / "vigil.env").read_text()
        r = self.install(self.copy_as_build("20991231-newer"))
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.current(), "20991231-newer")
        self.assertEqual(Path(os.readlink(self.root / "previous")).name, first)
        self.assertEqual((self.etc / "vigil.env").read_text(), secret)   # same secret key and DB password
        self.assertNotIn("Private preview login", r.stdout)               # password not reprinted

    def test_older_settings_file_gets_a_receipt_key_once(self):
        self.assertEqual(self.install().returncode, 0)
        envf = self.etc / "vigil.env"
        old = "\n".join(l for l in envf.read_text().split("\n") if not l.startswith("VIGIL_RECEIPT"))
        envf.write_text(old)                                            # as installed before Receipts existed
        self.assertEqual(self.install(self.copy_as_build("20991231-newer")).returncode, 0)
        env = envf.read_text()
        self.assertTrue(env.startswith(old))                            # nothing already there was changed
        key = re.search(r"VIGIL_RECEIPT_KEY=([0-9a-f]{64})", env).group(1)
        self.assertEqual(self.install(self.copy_as_build("20991231-newest")).returncode, 0)
        self.assertEqual(envf.read_text().count("VIGIL_RECEIPT_KEY="), 1)
        self.assertIn(key, envf.read_text())                            # never replaced

    def test_broken_build_switches_back_by_itself(self):
        self.assertEqual(self.install().returncode, 0)
        good = self.current()
        (self.box / "api_down").touch()
        r = self.install(self.copy_as_build("20991231-broken"))
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("switched back", r.stderr)
        self.assertEqual(self.current(), good)

    def test_manual_rollback(self):
        self.assertEqual(self.install().returncode, 0)
        first = self.current()
        self.assertEqual(self.install(self.copy_as_build("20991231-newer")).returncode, 0)
        r = self.run_sh(REPO / "deploy/rollback.sh", extra={"VIGIL_ROOT": posix(self.root)})
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.current(), first)

    def test_rollback_with_nothing_to_go_back_to(self):
        self.assertEqual(self.install().returncode, 0)
        r = self.run_sh(REPO / "deploy/rollback.sh")
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("No previous build", r.stdout)

    def test_refuses_something_that_is_not_a_package(self):
        bad = self.box / "bad.tar.gz"
        with tarfile.open(bad, "w:gz") as t:
            f = self.box / "x.txt"; f.write_text("x"); t.add(f, arcname="x.txt")
        r = self.install(bad)
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("not a Vigil package", r.stderr)
        self.assertFalse((self.root / "current").exists())

    def test_nginx_rejection_leaves_other_sites_alone(self):
        (self.box / "nginx_fails").touch()
        r = self.install()
        self.assertNotEqual(r.returncode, 0)
        self.assertIn("Other sites are unchanged", r.stderr)
        self.assertFalse((self.nginx / "sites-enabled/vigil").exists())

    def test_public_switch_removes_the_login(self):
        r = self.install(VIGIL_PUBLIC="1")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        site = (self.nginx / "sites-available/vigil").read_text()
        self.assertNotIn("auth_basic", site)


if __name__ == "__main__":
    unittest.main(verbosity=2)
