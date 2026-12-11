"""AYAT Authoritative Backend 92-Phase Capability System."""

from ayat.phases.capabilities import DomainCapabilityService
from ayat.phases.catalog import PHASE_CATALOG_SEEDS, group_for_phase
from ayat.phases.engine import PhaseCapabilityEngine

__all__ = [
    "DomainCapabilityService",
    "PHASE_CATALOG_SEEDS",
    "PhaseCapabilityEngine",
    "group_for_phase",
]
