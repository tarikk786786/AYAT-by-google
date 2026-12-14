"""Backend hardening slice (clean-room port of sister-checkout concepts).

Covers: memory provenance secret guard + read-out masking, fail-closed
emergency stop (budget row + phase/factory/MCP bypasses), pairing
challenge hygiene (hashed at rest, expiry, attempt limit, owner-only
reveal), and DPAPI-sealed HMAC key migration.
"""

from __future__ import annotations

import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from ayat.config import AyatConfig
from ayat.db.database import AyatDatabase
from ayat.memory.service import MemoryService
from ayat.security.control_plane import AyatControlPlane
from ayat.security.permissions import PermissionEngine, redact_secrets


def _make_config(tmp: Path) -> AyatConfig:
    return AyatConfig(
        data_dir=tmp,
        db_path=tmp / "ayat.sqlite3",
        host="127.0.0.1",
        port=8000,
    )


class MemoryGuardTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.db = AyatDatabase(self.tmp / "ayat.sqlite3")
        self.mem = MemoryService(self.db)

    def tearDown(self) -> None:
        rt = getattr(self, "rt", None)

        if rt is not None:

            try:

                rt.shutdown()

            except Exception:

                pass

        self._tmp.cleanup()

    def test_secret_in_provenance_rejected(self) -> None:
        with self.assertRaises(ValueError):
            self.mem.add_memory(
                "fact", "User likes tea", "leaked key sk-abcdefghijklmnop123456"
            )

    def test_generic_password_and_jwt_patterns(self) -> None:
        for bad in (
            "password=hunter2secret",
            "api_key: abcdef1234567890secret",
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3AAAA",
            "-----BEGIN RSA PRIVATE KEY-----\nstuff",
        ):
            with self.assertRaises(ValueError, msg=bad[:30]):
                self.mem.add_memory("fact", bad, "owner told me")

    def test_readout_masks_legacy_secret_rows(self) -> None:
        # Simulate a row that entered before the guard (direct SQL).
        conn = self.db.connect()
        try:
            conn.execute(
                """
                INSERT INTO memories (id, category, summary, provenance, confidence,
                    consent_granted, scope, sensitivity, retention_days, created_at, updated_at)
                VALUES ('mem-legacy1', 'fact', 'old key sk-abcdefghijklmnop123456 was here',
                    'imported', 0.9, 1, 'personal', 'standard', NULL, '2026-01-01', '2026-01-01')
                """
            )
            conn.commit()
        finally:
            conn.close()
        row = self.mem.get_memory("mem-legacy1")
        assert row is not None
        self.assertNotIn("sk-abcdefghijklmnop123456", str(row["summary"]))
        self.assertIn("[REDACTED_SECRET]", str(row["summary"]))

    def test_export_masks_secrets(self) -> None:
        self.mem.add_memory("fact", "Owner prefers mornings", "user confirmation")
        out = json.dumps(self.mem.export_all())
        self.assertNotIn("sk-", out)


class FailClosedStopTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.cfg = _make_config(self.tmp)
        self.db = AyatDatabase(self.cfg.db_path)
        self.perms = PermissionEngine()
        self.cp = AyatControlPlane(self.db, self.perms, self.tmp)

    def tearDown(self) -> None:
        rt = getattr(self, "rt", None)

        if rt is not None:

            try:

                rt.shutdown()

            except Exception:

                pass

        self._tmp.cleanup()

    def test_fresh_budget_row_starts_locked(self) -> None:
        # Delete the row the constructor created; next read recreates it.
        conn = self.db.connect()
        try:
            conn.execute("DELETE FROM execution_budgets WHERE id = 'global'")
            conn.commit()
        finally:
            conn.close()
        self.assertTrue(self.cp.is_emergency_locked())
        self.assertEqual(self.cp.get_budgets()["autonomyMode"], "manual")

    def test_execution_denied_until_resume(self) -> None:
        res = self.cp.authorize_execution("system.health", "read_only")
        self.assertFalse(res["allowed"])
        self.assertEqual(res["status"], "stopped")
        self.cp.resume_execution("owner resumed")
        res2 = self.cp.authorize_execution("system.health", "read_only")
        self.assertTrue(res2["allowed"])


class PhaseFactoryMcpGateTest(unittest.TestCase):
    """Emergency stop must cover phase execution, factory builds, MCP calls."""

    def setUp(self) -> None:
        from ayat.api.app import AyatRuntimeContainer

        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.rt = AyatRuntimeContainer(_make_config(self.tmp))

    def tearDown(self) -> None:
        rt = getattr(self, "rt", None)

        if rt is not None:

            try:

                rt.shutdown()

            except Exception:

                pass

        self._tmp.cleanup()

    def test_phase_execute_blocked_when_stopped(self) -> None:
        self.rt.control_plane.emergency_stop("test stop")
        res = self.rt.phases.execute_phase(37, {"language": "urdu"})
        self.assertFalse(res["ok"])
        self.assertEqual(res["status"], "stopped")

    def test_factory_start_build_blocked_when_stopped(self) -> None:
        self.rt.control_plane.emergency_stop("test stop")
        res = self.rt.factory.start_build("proposal-12345678")
        self.assertFalse(res["ok"])
        self.assertEqual(res["status"], "stopped")

    def test_mcp_call_tool_blocked_when_stopped(self) -> None:
        self.rt.control_plane.emergency_stop("test stop")
        with self.assertRaises(RuntimeError):
            self.rt.mcp.call_tool("srv-x", "some_tool", {})


class PairingHardeningTest(unittest.TestCase):
    def setUp(self) -> None:
        from ayat.phases.capabilities import DomainCapabilityService

        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.cfg = _make_config(self.tmp)
        self.db = AyatDatabase(self.cfg.db_path)
        self.perms = PermissionEngine()
        self.cp = AyatControlPlane(self.db, self.perms, self.tmp)

    def tearDown(self) -> None:
        rt = getattr(self, "rt", None)

        if rt is not None:

            try:

                rt.shutdown()

            except Exception:

                pass

        self._tmp.cleanup()

    def test_challenge_hashed_at_rest_reveal_only_with_owner_disclosure(self) -> None:
        from ayat.phases.capabilities import DomainCapabilityService

        caps = DomainCapabilityService(
            config=self.cfg,
            db=self.db,
            memory=MemoryService(self.db),
            tools=None,  # type: ignore[arg-type]
            permissions=self.perms,
            ops=None,  # type: ignore[arg-type]
            computer_control=None,  # type: ignore[arg-type]
            workspace_root=self.tmp,
        )
        hidden = caps.create_pairing_challenge({"name": "Phone"})
        self.assertTrue(hidden["ok"])
        self.assertNotIn("challengeCode", hidden)  # default: never returned
        dev_id = hidden["device"]["id"]

        conn = self.db.connect()
        try:
            row = conn.execute(
                "SELECT challenge_code_hash, challenge_expires_at FROM paired_devices WHERE id = ?",
                (dev_id,),
            ).fetchone()
        finally:
            conn.close()
        self.assertIsNotNone(row["challenge_code_hash"])
        self.assertNotEqual(row["challenge_code_hash"], "000000")
        self.assertIsNotNone(row["challenge_expires_at"])

        revealed = caps.create_pairing_challenge(
            {"name": "Phone 2"}, owner_disclosed=True
        )
        self.assertIn("challengeCode", revealed)
        code = revealed["challengeCode"]
        dev2 = revealed["device"]["id"]

        # Wrong attempts are counted; correct code still verifies within limit.
        for _ in range(2):
            bad = caps.verify_pairing_challenge(dev2, "000000")
            self.assertFalse(bad["ok"])
        good = caps.verify_pairing_challenge(dev2, code)
        self.assertTrue(good["ok"])
        self.assertTrue(good.get("sessionToken"))  # opaque token issued

    def test_expired_challenge_rejected(self) -> None:
        from ayat.phases.capabilities import DomainCapabilityService

        caps = DomainCapabilityService(
            config=self.cfg,
            db=self.db,
            memory=MemoryService(self.db),
            tools=None,  # type: ignore[arg-type]
            permissions=self.perms,
            ops=None,  # type: ignore[arg-type]
            computer_control=None,  # type: ignore[arg-type]
            workspace_root=self.tmp,
        )
        revealed = caps.create_pairing_challenge(
            {"name": "Old Phone"}, owner_disclosed=True
        )
        dev_id = revealed["device"]["id"]
        conn = self.db.connect()
        try:
            conn.execute(
                "UPDATE paired_devices SET challenge_expires_at = '2000-01-01T00:00:00+00:00' WHERE id = ?",
                (dev_id,),
            )
            conn.commit()
        finally:
            conn.close()
        res = caps.verify_pairing_challenge(dev_id, revealed["challengeCode"])
        self.assertFalse(res["ok"])


class DpapiSealTest(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.tmp = Path(self._tmp.name)
        self.cfg = _make_config(self.tmp)
        self.db = AyatDatabase(self.cfg.db_path)

    def tearDown(self) -> None:
        rt = getattr(self, "rt", None)

        if rt is not None:

            try:

                rt.shutdown()

            except Exception:

                pass

        self._tmp.cleanup()

    def test_hmac_key_sealed_out_of_db(self) -> None:
        import sys

        if sys.platform != "win32":
            self.skipTest("DPAPI is Windows-only")
        perms = PermissionEngine()
        AyatControlPlane(self.db, perms, self.tmp)

        conn = self.db.connect()
        try:
            row = conn.execute(
                "SELECT value_json FROM app_settings WHERE key = '_internal.approval_hmac_key'"
            ).fetchone()
        finally:
            conn.close()
        if row is not None:
            raw = str(row["value_json"])
            # Stored value must not be the bare 64-hex key.
            self.assertFalse(
                len(raw.strip('"')) == 64 and all(c in "0123456789abcdef" for c in raw.strip('"')),
                "HMAC key still stored as bare hex in DB",
            )

        secrets_path = self.tmp / "config" / "secrets.json"
        self.assertTrue(secrets_path.exists(), "sealed sidecar missing")
        sealed = json.loads(secrets_path.read_text(encoding="utf-8"))
        payload = json.dumps(sealed)
        self.assertNotIn("approval_hmac_key_hex", payload.replace("sealed", ""))


if __name__ == "__main__":
    unittest.main()
