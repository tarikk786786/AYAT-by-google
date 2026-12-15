"""End-to-end project_id isolation for memories.

Covers two projects in the same database:
- list_memories filters by project_id
- search filters by project_id
- no cross-project leakage
- delete in one project does not affect another
"""

from __future__ import annotations

import unittest

from ayat.api.app import AyatRuntimeContainer
from ayat.config import AyatConfig


class MemoryIsolationTestSuite(unittest.TestCase):
    def setUp(self) -> None:
        import shutil
        import tempfile
        from pathlib import Path

        self.tmp_dir = Path(tempfile.mkdtemp(prefix="ayat_mem_iso_"))
        self.cfg = AyatConfig(
            data_dir=self.tmp_dir,
            db_path=self.tmp_dir / "ayat.sqlite3",
            backup_dir=self.tmp_dir / "backups",
        )
        self.rt = AyatRuntimeContainer(self.cfg, start_worker=False)
        self.rt.control_plane.set_emergency_lock(False, reason="test fixture owner resume")

    def tearDown(self) -> None:
        self.rt.shutdown()
        import shutil

        shutil.rmtree(self.tmp_dir, ignore_errors=True)

    def _seed_project(self, pid: str, name: str) -> None:
        conn = self.rt.db.connect()
        try:
            conn.execute(
                "INSERT INTO projects (id, name, description, created_at, updated_at) "
                "VALUES (?, ?, ?, datetime('now'), datetime('now'))",
                (pid, name, f"{name} workspace"),
            )
            conn.commit()
        finally:
            conn.close()

    def test_two_projects_list_and_search_filter_by_project_id(self) -> None:
        self._seed_project("proj-a", "Project Alpha")
        self._seed_project("proj-b", "Project Beta")

        mem_a = self.rt.memory.add_memory(
            category="project",
            summary="Alpha project architecture review due Friday",
            provenance="Owner meeting notes",
            project_id="proj-a",
        )
        self.assertEqual(mem_a["projectId"], "proj-a")

        mem_b = self.rt.memory.add_memory(
            category="project",
            summary="Beta project client deliverable draft",
            provenance="Client briefing",
            project_id="proj-b",
        )
        self.assertEqual(mem_b["projectId"], "proj-b")

        # list_memories scoped to project A excludes project B
        list_a = self.rt.memory.list_memories(project_id="proj-a")
        self.assertEqual(len(list_a), 1)
        self.assertEqual(list_a[0]["id"], mem_a["id"])
        self.assertEqual(list_a[0]["projectId"], "proj-a")

        list_b = self.rt.memory.list_memories(project_id="proj-b")
        self.assertEqual(len(list_b), 1)
        self.assertEqual(list_b[0]["id"], mem_b["id"])
        self.assertEqual(list_b[0]["projectId"], "proj-b")

        # search scoped to project A must NOT return project B's memory
        hits_a = self.rt.memory.search("architecture", project_id="proj-a")
        self.assertEqual(len(hits_a), 1)
        self.assertEqual(hits_a[0]["id"], mem_a["id"])

        hits_b = self.rt.memory.search("deliverable", project_id="proj-b")
        self.assertEqual(len(hits_b), 1)
        self.assertEqual(hits_b[0]["id"], mem_b["id"])

        # Project A search returns zero hits for project B's keyword
        hits_a2 = self.rt.memory.search("deliverable", project_id="proj-a")
        self.assertEqual(len(hits_a2), 0)

        hits_b2 = self.rt.memory.search("architecture", project_id="proj-b")
        self.assertEqual(len(hits_b2), 0)

    def test_no_cross_project_leakage(self) -> None:
        self._seed_project("proj-x", "Project X")
        self._seed_project("proj-y", "Project Y")

        self.rt.memory.add_memory(
            category="fact",
            summary="Project X secret roadmap item",
            provenance="Lead",
            project_id="proj-x",
        )
        self.rt.memory.add_memory(
            category="fact",
            summary="Project Y confidential budget figure",
            provenance="Finance",
            project_id="proj-y",
        )

        x_list = self.rt.memory.list_memories(project_id="proj-x")
        self.assertEqual(len(x_list), 1)
        self.assertEqual(x_list[0]["projectId"], "proj-x")

        y_list = self.rt.memory.list_memories(project_id="proj-y")
        self.assertEqual(len(y_list), 1)
        self.assertEqual(y_list[0]["projectId"], "proj-y")

        # Cross-keyword search must not leak
        self.assertEqual(len(self.rt.memory.search("budget", project_id="proj-x")), 0)
        self.assertEqual(len(self.rt.memory.search("roadmap", project_id="proj-y")), 0)

    def test_delete_in_one_project_does_not_affect_another(self) -> None:
        self._seed_project("proj-p", "Project P")
        self._seed_project("proj-q", "Project Q")

        mem_p = self.rt.memory.add_memory(
            category="project",
            summary="Project P alpha milestone",
            provenance="Planner",
            project_id="proj-p",
        )
        mem_q = self.rt.memory.add_memory(
            category="project",
            summary="Project Q beta milestone",
            provenance="Planner",
            project_id="proj-q",
        )

        # Delete only project P's memory
        deleted = self.rt.memory.delete_memory(mem_p["id"], project_id="proj-p")
        self.assertTrue(deleted)

        # Project P now empty
        self.assertEqual(len(self.rt.memory.list_memories(project_id="proj-p")), 0)

        # Project Q's memory untouched
        q_list = self.rt.memory.list_memories(project_id="proj-q")
        self.assertEqual(len(q_list), 1)
        self.assertEqual(q_list[0]["id"], mem_q["id"])
        self.assertEqual(q_list[0]["summary"], "Project Q beta milestone")

        # Search across project Q still finds Q's memory only
        hits_q = self.rt.memory.search("milestone", project_id="proj-q")
        self.assertEqual(len(hits_q), 1)
        self.assertEqual(hits_q[0]["id"], mem_q["id"])

        # Search across project P finds nothing
        hits_p = self.rt.memory.search("milestone", project_id="proj-p")
        self.assertEqual(len(hits_p), 0)

    def test_update_scoped_by_project_id(self) -> None:
        self._seed_project("proj-u", "Project U")

        mem = self.rt.memory.add_memory(
            category="fact",
            summary="Original project U summary",
            provenance="Origin",
            project_id="proj-u",
        )

        updated = self.rt.memory.update_memory(
            mem["id"], "Updated project U summary", project_id="proj-u"
        )
        self.assertIsNotNone(updated)
        self.assertEqual(updated["summary"], "Updated project U summary")

        # Wrong project_id must not update (returns None / no-op)
        noop = self.rt.memory.update_memory(mem["id"], "Should not stick", project_id="other-proj")
        self.assertIsNone(noop)

        # Confirm the original project-u value is intact
        still = self.rt.memory.get_memory(mem["id"])
        self.assertEqual(still["summary"], "Updated project U summary")
        self.assertEqual(still["projectId"], "proj-u")

    def test_delete_with_wrong_project_id_is_noop(self) -> None:
        self._seed_project("proj-d", "Project D")

        mem = self.rt.memory.add_memory(
            category="fact",
            summary="Project D deletable memory",
            provenance="Origin",
            project_id="proj-d",
        )

        deleted_wrong = self.rt.memory.delete_memory(mem["id"], project_id="wrong-proj")
        self.assertFalse(deleted_wrong)

        still = self.rt.memory.get_memory(mem["id"])
        self.assertIsNotNone(still)
        self.assertEqual(still["summary"], "Project D deletable memory")


if __name__ == "__main__":
    unittest.main()
