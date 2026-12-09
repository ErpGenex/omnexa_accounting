# Copyright (c) 2026, Omnexa and contributors
# License: MIT. See license.txt

"""Dynamic Account Segment engine.

Segment definitions live in ``CoA Settings.numbering_segments``
(child table ``CoA Numbering Segment``). The number of segments is NOT
fixed — administrators add/remove/reorder segments from the
*Dynamic Account Segment Manager* screen. Every published change bumps
``CoA Settings.schema_version`` and snapshots the definition into
``CoA Segment Schema Version`` for audit/rollback.

Resolution sources (``segment_type``):
  Fixed, Account Class, Company, Branch, Activity, Project,
  Cost Center, Department, Contract, Business Unit, Location,
  Account Type, Sub Account Type, Natural Account, Year, Serial,
  Custom Field.

Backward compatibility:
  * Rows created before this feature have ``is_active`` NULL — treated
    as active, ``include_in_account_code`` NULL — treated as included.
  * ``CoA Settings.config_status`` NULL/'' is treated as *Published*
    so existing configurations keep driving the numbering engine.
  * When no effective segments exist (or config is Draft), callers fall
    back to class masks / ``ACCT-`` serial exactly as before.
"""

from __future__ import annotations

import json
import re

import frappe
from frappe import _
from frappe.utils import nowdate, today

SERIAL_TYPES = {"Serial"}
MAX_SERIAL_TRIES = 500
MAX_SEGMENTS_HARD_LIMIT = 30  # configurable technical ceiling

SEGMENT_CATEGORIES = ("Organizational", "Project", "Accounting", "Analytical")
DATA_TYPES = ("Text", "Code", "Number", "Link")

# segment_type -> (doctype, code field) used for link-style resolution
_LINK_SOURCES = {
	"Company": ("Company", "abbr"),
	"Branch": ("Branch", "branch_code"),
	"Activity": ("Activity", "activity_code"),
	"Project": ("Project", "project_code"),
	"Cost Center": ("Cost Center", "name"),
	"Department": ("Department", "department_code"),
	"Contract": ("Project Contract", "name"),
	"Business Unit": ("Business Unit", "unit_code"),
	"Location": ("Location", "location_code"),
}

# GL Account field names that may feed a segment directly
_DOC_FIELD_SOURCES = {
	"Account Type": "main_account_type",
	"Sub Account Type": "sub_account_type",
	"Natural Account": "account_name",
	"Account Class": "account_class",
	"Account Number": "account_number",
}


def _settings_name(company: str | None) -> str | None:
	if not company:
		return None
	return frappe.db.get_value("CoA Settings", {"company": company}, "name")


def get_settings(company: str | None) -> dict:
	"""Return {name, status, schema_version, published_at, published_by}."""
	name = _settings_name(company)
	if not name:
		return {}
	row = frappe.db.get_value(
		"CoA Settings",
		name,
		["config_status", "schema_version", "published_at", "published_by"],
		as_dict=True,
	)
	status = (row.config_status or "").strip()
	# Legacy rows (NULL/'') behave as Published for backward compatibility.
	return {
		"name": name,
		"status": status or "Published",
		"raw_status": status,
		"schema_version": cint0(row.schema_version),
		"published_at": row.published_at,
		"published_by": row.published_by,
	}


def _in_window(seg, on_date=None) -> bool:
	on_date = on_date or today()
	eff_from = seg.get("effective_from")
	eff_to = seg.get("effective_to")
	if eff_from and str(eff_from) > str(on_date):
		return False
	if eff_to and str(eff_to) < str(on_date):
		return False
	return True


def _include_in_code(seg) -> bool:
	v = seg.get("include_in_account_code")
	# NULL (legacy rows) => included
	return v is None or cint0(v) == 1


def _raw_segments(company: str | None) -> list[dict]:
	name = _settings_name(company)
	if not name:
		return []
	return frappe.get_all(
		"CoA Numbering Segment",
		filters={"parent": name, "parenttype": "CoA Settings"},
		fields=[
			"seq", "segment_key", "segment_name_en", "segment_name_ar",
			"segment_category", "data_type", "segment_type", "value",
			"length", "pad_char", "separator", "is_required",
			"allow_general_value", "general_value", "parent_segment",
			"validation_rule", "is_active", "include_in_account_code",
			"include_in_account_combination", "effective_from", "effective_to",
		],
		order_by="seq asc, creation asc",
	)


def get_effective_segments(company: str | None, *,
						   include_inactive: bool = False,
						   for_preview: bool = False) -> list[dict]:
	"""Active segments that participate in the account code, ordered by seq.

	``for_preview`` bypasses the Draft gate so the manager screen can
	preview unpublished configurations.
	"""
	if not company:
		return []
	settings = get_settings(company)
	if not for_preview and settings.get("status") == "Draft":
		return []
	out = []
	for seg in _raw_segments(company):
		if not include_inactive and not _segment_is_active(seg):
			continue
		if not _in_window(seg):
			continue
		out.append(seg)
	return out


def _segment_is_active(seg) -> bool:
	v = seg.get("is_active")
	# Legacy rows: NULL => active. Explicit 0/'0' => inactive.
	if v is None or v == "":
		return True
	return cint0(v) == 1


def code_segments(segments: list[dict]) -> list[dict]:
	return [s for s in segments if _include_in_code(s)]


def cint0(v) -> int:
	try:
		return int(v or 0)
	except (TypeError, ValueError):
		return 0


def _pad(value: str, length: int, pad_char: str) -> str:
	if not length or length <= 0:
		return value
	pad = (pad_char or "0")[:1] or "0"
	return value.rjust(length, pad) if len(value) < length else value


def _class_prefix(company: str, account_class: str | None, override: str | None) -> str:
	if override and override.strip():
		return override.strip()
	from omnexa_accounting.utils.coa_settings import get_company_masks

	mask = (get_company_masks(company).get(account_class or "") or "").strip()
	m = re.match(r"^[^xX]+", mask)
	return m.group(0) if m else ""


def _general_or_none(seg: dict) -> str | None:
	if cint0(seg.get("allow_general_value")) and (seg.get("general_value") or "").strip():
		return str(seg.get("general_value")).strip()
	return None


def _resolve_link_source(seg_type: str, doc, company: str, seg: dict) -> str | None:
	spec = _LINK_SOURCES.get(seg_type)
	if not spec:
		return None
	doctype, default_code_field = spec
	# ``value`` may name a different code field on the linked doctype
	# (e.g. the ``segment_code`` custom field) instead of the default.
	code_field = (seg.get("value") or "").strip() or default_code_field
	# Determine the linked doc name: doc.<segment_type-lower> or doc.get(link_field)
	link_field = {
		"Company": "company", "Branch": "branch", "Activity": "activity",
		"Project": "project", "Cost Center": "cost_center",
		"Department": "department", "Contract": "contract",
		"Business Unit": "business_unit", "Location": "location",
	}.get(seg_type, "")
	linked = getattr(doc, link_field, None) if link_field else None
	if not linked:
		return _general_or_none(seg)
	# ``value`` may point at an alternate code field (e.g. ``segment_code``);
	# fall back to the doctype's default code field when it is empty.
	fields = [code_field]
	if code_field != default_code_field:
		fields.append(default_code_field)
	vals = frappe.db.get_value(doctype, linked, fields, as_dict=True) or {}
	code = ""
	for f in fields:
		code = str(vals.get(f) or "").strip()
		if code:
			break
	return _general_or_none(seg) if not code else code


def _resolve_segment(seg: dict, doc, company: str) -> str | None:
	seg_type = (seg.get("segment_type") or "").strip()
	value = (seg.get("value") or "").strip()
	length = cint0(seg.get("length"))
	pad_char = seg.get("pad_char") or "0"

	if seg_type == "Fixed":
		out = value or None
	elif seg_type == "Account Class":
		out = _class_prefix(company, getattr(doc, "account_class", None), value)
	elif seg_type == "Year":
		out = str(nowdate())[:4]
	elif seg_type == "Serial":
		return None  # handled separately
	elif seg_type == "Custom Field":
		field = value or (seg.get("segment_key") or "")
		out = getattr(doc, field, None) or (doc.get(field) if hasattr(doc, "get") else None)
	elif seg_type in ("Main Account Type Code", "Sub Account Type Code"):
		link_field = ("main_account_type" if seg_type.startswith("Main")
					  else "sub_account_type")
		link = getattr(doc, link_field, None)
		if not link and hasattr(doc, "get"):
			link = doc.get(link_field)
		out = (frappe.db.get_value("Account Type", link, "type_code")
			   if link else None)
		if not out:
			out = _general_or_none(seg)
	elif seg_type in _LINK_SOURCES:
		out = _resolve_link_source(seg_type, doc, company, seg)
	elif seg_type in _DOC_FIELD_SOURCES:
		field = _DOC_FIELD_SOURCES[seg_type]
		out = getattr(doc, field, None)
		if not out and field != seg_type:
			out = getattr(doc, seg_type, None)
	else:
		# Unknown/custom segment_type: try doc attribute then general value.
		out = getattr(doc, seg_type, None) if seg_type else None
		if out is None and hasattr(doc, "get"):
			out = doc.get(seg_type) or doc.get(seg.get("segment_key") or "")
		out = out or _general_or_none(seg)

	if out is None or str(out).strip() == "":
		out = _general_or_none(seg)
	if out is None:
		return None
	return _pad(str(out).strip(), length, pad_char)


def _render_prefix(segments: list[dict], doc, company: str) -> tuple[str, dict | None]:
	parts: list[str] = []
	serial_seg = None
	for seg in segments:
		seg_type = (seg.get("segment_type") or "").strip()
		if seg_type in SERIAL_TYPES:
			serial_seg = seg
			continue
		resolved = _resolve_segment(seg, doc, company)
		if resolved is None:
			continue
		if parts:
			parts.append(seg.get("separator") or "")
		parts.append(resolved)
	return "".join(parts), serial_seg


def _escape_like(value: str) -> str:
	return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _next_serial(prefix: str, company: str, serial_seg: dict) -> str:
	length = cint0(serial_seg.get("length")) or 4
	pad_char = (serial_seg.get("pad_char") or "0")[:1] or "0"
	sep = serial_seg.get("separator") or ""
	serial_sep = sep if prefix else ""
	# Scope the uniqueness scan to this prefix instead of the whole table.
	if prefix:
		rows = frappe.db.sql(
			"""
			SELECT account_number FROM `tabChart of Account`
			WHERE company <=> %s AND account_number LIKE %s
			""",
			(company, _escape_like(prefix) + "%"),
		)
	else:
		rows = frappe.db.sql(
			"""
			SELECT account_number FROM `tabChart of Account`
			WHERE company <=> %s AND account_number IS NOT NULL AND account_number != ''
			""",
			(company,),
		)
	existing = {r[0] for r in rows}
	for n in range(1, MAX_SERIAL_TRIES + 1):
		candidate = prefix + serial_sep + str(n).rjust(length, pad_char)
		if candidate not in existing:
			return candidate
	return prefix + serial_sep + frappe.generate_hash(length=6).upper()


def build_account_number(doc, company: str | None = None,
						 for_preview: bool = False) -> str:
	"""Build account number from effective published segments. '' if none."""
	company = company or getattr(doc, "company", None)
	segments = code_segments(get_effective_segments(company, for_preview=for_preview))
	if not segments:
		return ""
	prefix, serial_seg = _render_prefix(segments, doc, company)
	if serial_seg is not None:
		return _next_serial(prefix, company, serial_seg)
	return prefix or ""


def preview_account_shape(company: str | None, sample: dict | None = None) -> dict:
	"""Render the full account-number *shape*: every code segment in order.

	Resolved dimensions show their real code; anything missing renders as
	zeros padded to the segment length (``<serial>`` shows zeros too), so
	the preview always looks like a real account number, e.g.
	``02-002-019-000-00-00-00000``.
	"""
	company = company or (sample or {}).get("company")
	sample = sample or {}
	doc = frappe._dict(
		company=company,
		account_class=sample.get("account_class"),
		branch=sample.get("branch"),
		activity=sample.get("activity"),
		project=sample.get("project"),
		parent_account=sample.get("parent_account"),
	)
	segments = code_segments(get_effective_segments(company, for_preview=True))
	parts: list[dict] = []
	shape_parts: list[str] = []
	for seg in segments:
		seg_type = (seg.get("segment_type") or "").strip()
		key = (seg.get("segment_key") or seg_type or "").strip()
		sep = seg.get("separator") or ""
		length = cint0(seg.get("length")) or (5 if seg_type in SERIAL_TYPES else 2)
		if seg_type in SERIAL_TYPES:
			display = "0" * length
			shape_parts.append((sep if shape_parts else "") + display)
			parts.append({
				"seq": seg.get("seq"), "key": key, "type": seg_type,
				"name_en": seg.get("segment_name_en"), "name_ar": seg.get("segment_name_ar"),
				"value": display, "resolved": False, "placeholder": "<serial>",
				"separator": sep,
			})
			continue
		raw = _resolve_segment(seg, doc, company or "")
		display = raw if raw is not None else "0" * length
		shape_parts.append((sep if shape_parts else "") + display)
		parts.append({
			"seq": seg.get("seq"), "key": key, "type": seg_type,
			"name_en": seg.get("segment_name_en"), "name_ar": seg.get("segment_name_ar"),
			"value": display, "resolved": raw is not None,
			"placeholder": None,
			"separator": sep,
		})
	return {"shape": "".join(shape_parts), "parts": parts}


def resolve_doc_segments(doc, company: str | None = None,
						 for_preview: bool = False) -> dict:
	"""Resolve every effective segment value for a document -> {key: value}."""
	company = company or getattr(doc, "company", None)
	out = {}
	for seg in get_effective_segments(company, for_preview=for_preview):
		# Account Combination membership: NULL (legacy) => included
		if seg.get("include_in_account_combination") is not None \
				and cint0(seg.get("include_in_account_combination")) != 1:
			continue
		key = (seg.get("segment_key") or seg.get("segment_type") or "").strip()
		if not key:
			continue
		seg_type = (seg.get("segment_type") or "").strip()
		if seg_type in SERIAL_TYPES:
			continue
		val = _resolve_segment(seg, doc, company)
		if val is not None:
			out[key] = val
	return out


def parse_account_number(company: str | None, account_number: str,
						 for_preview: bool = False) -> dict:
	"""Split an account number back into {segment_key: raw_value}.

	Walks code segments in seq order: consumes the separator (if defined)
	then ``length`` characters (or up to the next segment's separator
	when length is 0). Best-effort for codes built by this engine.
	"""
	segments = code_segments(get_effective_segments(company, for_preview=for_preview))
	result = {}
	if not segments or not account_number:
		return result
	code = str(account_number)
	pos = 0
	for i, seg in enumerate(segments):
		sep = (seg.get("separator") or "")
		if sep and code.startswith(sep, pos):
			pos += len(sep)
		length = cint0(seg.get("length"))
		key = (seg.get("segment_key") or seg.get("segment_type") or "").strip()
		if length > 0:
			result[key] = code[pos:pos + length]
			pos += length
		else:
			# unbounded: take until next segment's separator or end
			next_sep = ""
			for nxt in segments[i + 1:]:
				if (nxt.get("separator") or ""):
					next_sep = nxt.get("separator")
					break
			if next_sep:
				end = code.find(next_sep, pos)
				result[key] = code[pos:end if end != -1 else len(code)]
				pos = end if end != -1 else len(code)
			else:
				result[key] = code[pos:]
				pos = len(code)
				break
		if pos >= len(code):
			break
	return result


def resolve_account_segments(gl_account_name: str) -> dict:
	"""Return stored segment values for a GL Account (falls back to parse)."""
	row = frappe.db.get_value(
		"Chart of Account", gl_account_name,
		["company", "account_number", "segment_values", "account_schema_version"],
		as_dict=True,
	)
	if not row:
		return {}
	stored = {}
	if row.segment_values:
		try:
			stored = json.loads(row.segment_values) or {}
		except (TypeError, ValueError):
			stored = {}
	if stored:
		stored["_schema_version"] = cint0(row.account_schema_version)
		return stored
	parsed = parse_account_number(row.company, row.account_number)
	parsed["_schema_version"] = cint0(row.account_schema_version)
	return parsed


# ---------------------------------------------------------------------------
# Configuration validation / preview / publish
# ---------------------------------------------------------------------------

def normalize_segment_payload(row: dict, idx: int) -> dict:
	"""Normalize one segment row coming from the manager UI/API."""
	seg_type = (row.get("segment_type") or "").strip()
	key = (row.get("segment_key") or "").strip()
	if not key:
		key = re.sub(r"[^a-z0-9]+", "_", (seg_type or f"seg{idx}").lower()).strip("_") or f"seg{idx}"
	return {
		"seq": cint0(row.get("seq")) or idx,
		"segment_key": key[:140],
		"segment_name_en": (row.get("segment_name_en") or "").strip()[:140],
		"segment_name_ar": (row.get("segment_name_ar") or "").strip()[:140],
		"segment_category": (row.get("segment_category") or "").strip() or None,
		"data_type": (row.get("data_type") or "").strip() or None,
		"segment_type": seg_type or "Fixed",
		"value": (row.get("value") or "").strip(),
		"length": max(0, cint0(row.get("length"))),
		"pad_char": (row.get("pad_char") or "0")[:1] or "0",
		"separator": (row.get("separator") or "")[:10],
		"is_required": cint0(row.get("is_required")),
		"allow_general_value": cint0(row.get("allow_general_value")),
		"general_value": (row.get("general_value") or "").strip()[:140],
		"parent_segment": (row.get("parent_segment") or "").strip()[:140] or None,
		"validation_rule": (row.get("validation_rule") or "").strip(),
		"is_active": cint0(row.get("is_active")) if row.get("is_active") is not None else 1,
		"include_in_account_code": cint0(row.get("include_in_account_code"))
			if row.get("include_in_account_code") is not None else 1,
		"include_in_account_combination": cint0(row.get("include_in_account_combination"))
			if row.get("include_in_account_combination") is not None else 1,
		"effective_from": row.get("effective_from") or None,
		"effective_to": row.get("effective_to") or None,
	}


def validate_segment_config(segments: list[dict], company: str | None = None) -> dict:
	"""Return {errors: [...], warnings: [...]} for a proposed configuration."""
	errors: list[str] = []
	warnings: list[str] = []
	if len(segments) > MAX_SEGMENTS_HARD_LIMIT:
		errors.append(_("Segment count {0} exceeds technical limit {1}").format(
			len(segments), MAX_SEGMENTS_HARD_LIMIT))
	keys = [s.get("segment_key") for s in segments]
	dup = {k for k in keys if keys.count(k) > 1}
	for k in dup:
		errors.append(_("Duplicate segment_key: {0}").format(k))
	seqs = [s.get("seq") for s in segments]
	if len(set(seqs)) != len(seqs):
		warnings.append(_("Duplicate sequence numbers — ordering may be ambiguous."))
	serial_positions = [i for i, s in enumerate(segments)
						if (s.get("segment_type") or "") == "Serial"
						and _include_in_code(s)]
	if serial_positions and serial_positions[-1] != len(segments) - 1:
		# serial must be last *code* segment
		code_segs = code_segments(segments)
		last_code_idx = len(code_segs) - 1
		if serial_positions[-1] != last_code_idx:
			warnings.append(_("Serial segment is not the last segment in the account code."))
	for s in segments:
		st = (s.get("segment_type") or "")
		if st == "Fixed" and not (s.get("value") or "").strip():
			errors.append(_("Fixed segment '{0}' has no value.").format(s.get("segment_key")))
		if s.get("is_required") and not s.get("allow_general_value") \
				and st not in ("Fixed", "Year", "Serial"):
			warnings.append(_("Required segment '{0}' has no general value fallback.").format(
				s.get("segment_key")))
		if s.get("segment_category") and s["segment_category"] not in SEGMENT_CATEGORIES:
			errors.append(_("Invalid category '{0}' on segment '{1}'.").format(
				s["segment_category"], s.get("segment_key")))
		if s.get("data_type") and s["data_type"] not in DATA_TYPES:
			errors.append(_("Invalid data type '{0}' on segment '{1}'.").format(
				s["data_type"], s.get("segment_key")))
		parent = s.get("parent_segment")
		if parent and parent not in keys:
			errors.append(_("Segment '{0}' references unknown parent '{1}'.").format(
				s.get("segment_key"), parent))
		if s.get("effective_from") and s.get("effective_to") \
				and str(s["effective_from"]) > str(s["effective_to"]):
			errors.append(_("Segment '{0}': effective_from after effective_to.").format(
				s.get("segment_key")))
	# impact counts
	impact = {}
	if company:
		impact["accounts"] = frappe.db.count("Chart of Account", {"company": company})
		impact["journal_entries"] = frappe.db.count(
			"Journal Entry", {"company": company, "docstatus": 1})
		impact["journal_entry_accounts"] = frappe.db.sql(
			"""SELECT COUNT(*) FROM `tabJournal Entry Account` jea
			   INNER JOIN `tabJournal Entry` je ON je.name = jea.parent
			   WHERE je.company = %s AND je.docstatus = 1""", (company,))[0][0]
	return {"errors": errors, "warnings": warnings, "impact": impact}


def preview_configuration(company: str | None, segments: list[dict],
						  sample: dict | None = None) -> dict:
	"""Validate + render preview for a proposed segment list."""
	norm = [normalize_segment_payload(s, i + 1) for i, s in enumerate(segments)]
	check = validate_segment_config(norm, company)
	sample = sample or {}
	doc = frappe._dict(company=company, account_class=sample.get("account_class"),
					  branch=sample.get("branch"), activity=sample.get("activity"),
					  project=sample.get("project"))
	# render with for_preview so Draft configs still preview
	fake_settings_segments = norm
	prefix_parts: list[str] = []
	serial_seg = None
	for seg in code_segments(fake_settings_segments):
		if (seg.get("segment_type") or "") in SERIAL_TYPES:
			serial_seg = seg
			continue
		resolved = _resolve_segment(seg, doc, company or "")
		if resolved is None:
			prefix_parts.append(f"<{seg.get('segment_key') or seg.get('segment_type')}?>")
		else:
			prefix_parts.append(f"{seg.get('separator') or ''}{resolved}")
	# strip a leading separator artifact: separators belong *between* parts
	preview_code = "".join(prefix_parts).lstrip("-_. ") if prefix_parts else ""
	if serial_seg:
		sep = serial_seg.get("separator") or ""
		preview_code += (sep if preview_code else "") + "<serial>"
	current = get_effective_segments(company) if company else []
	current_code_segs = code_segments(current)
	return {
		"errors": check["errors"],
		"warnings": check["warnings"],
		"impact": check["impact"],
		"current_segment_count": len(current_code_segs),
		"new_segment_count": len(code_segments(norm)),
		"current_preview": _render_current_preview(company, sample),
		"new_preview": preview_code,
		"segment_lengths": [
			{"key": s.get("segment_key"), "length": s.get("length"),
			 "separator": s.get("separator"), "type": s.get("segment_type")}
			for s in norm if _include_in_code(s)
		],
		"can_publish": not check["errors"],
	}


def _render_current_preview(company, sample) -> str:
	if not company:
		return ""
	doc = frappe._dict(company=company, account_class=(sample or {}).get("account_class"),
					  branch=(sample or {}).get("branch"), activity=(sample or {}).get("activity"),
					  project=(sample or {}).get("project"))
	segs = code_segments(get_effective_segments(company))
	if not segs:
		return "(mask / fallback numbering)"
	prefix, serial_seg = _render_prefix(segs, doc, company)
	return prefix + ("<serial>" if serial_seg else "")


def _snapshot_segments(settings_name: str) -> list[dict]:
	return frappe.get_all(
		"CoA Numbering Segment",
		filters={"parent": settings_name, "parenttype": "CoA Settings"},
		fields=["seq", "segment_key", "segment_name_en", "segment_name_ar",
				"segment_category", "data_type", "segment_type", "value",
				"length", "pad_char", "separator", "is_required",
				"allow_general_value", "general_value", "parent_segment",
				"validation_rule", "is_active", "include_in_account_code",
				"include_in_account_combination", "effective_from", "effective_to"],
		order_by="seq asc, creation asc",
	)


def save_segments_draft(company: str, segments: list[dict],
						summary: str | None = None) -> dict:
	"""Replace the child rows with the proposed config; status -> Draft."""
	settings_name = _settings_name(company)
	if not settings_name:
		frappe.throw(_("No CoA Settings found for company {0}").format(company))
	norm = [normalize_segment_payload(s, i + 1) for i, s in enumerate(segments)]
	check = validate_segment_config(norm, company)
	if check["errors"]:
		frappe.throw("<br>".join(check["errors"]), title=_("Invalid segment configuration"))
	doc = frappe.get_doc("CoA Settings", settings_name)
	doc.set("numbering_segments", [])
	for s in norm:
		doc.append("numbering_segments", s)
	doc.config_status = "Draft"
	if summary:
		doc.last_change_summary = summary
	doc.flags.ignore_validate = True
	doc.flags.ignore_permissions = True
	doc.save()
	frappe.db.commit()
	return {"ok": True, "status": "Draft", "segment_count": len(norm),
			"warnings": check["warnings"]}


def publish_configuration(company: str, summary: str | None = None) -> dict:
	"""Validate, snapshot a new schema version and mark config Published."""
	settings_name = _settings_name(company)
	if not settings_name:
		frappe.throw(_("No CoA Settings found for company {0}").format(company))
	segments = _snapshot_segments(settings_name)
	# normalize so legacy rows (NULL keys) get stable generated keys
	segments = [normalize_segment_payload(s, i + 1) for i, s in enumerate(segments)]
	# only consider active rows for the published snapshot semantics
	check = validate_segment_config(
		[n for n in segments if _segment_is_active(n)], company)
	if check["errors"]:
		frappe.throw("<br>".join(check["errors"]), title=_("Cannot publish"))
	settings = frappe.get_doc("CoA Settings", settings_name)
	new_version = cint0(settings.schema_version) + 1
	ver = frappe.get_doc({
		"doctype": "CoA Segment Schema Version",
		"company": company,
		"version": new_version,
		"segment_count": len(segments),
		"status": "Published",
		"change_summary": summary or settings.last_change_summary,
		"published_by": frappe.session.user,
		"published_on": frappe.utils.now(),
		"segments_snapshot": json.dumps(segments, default=str, ensure_ascii=False),
	})
	ver.flags.ignore_permissions = True
	ver.insert()
	# supersede older versions
	frappe.db.set_value("CoA Segment Schema Version",
						{"company": company, "version": ["<", new_version], "status": "Published"},
						"status", "Superseded")
	settings.schema_version = new_version
	settings.config_status = "Published"
	settings.published_at = frappe.utils.now()
	settings.published_by = frappe.session.user
	settings.flags.ignore_validate = True
	settings.flags.ignore_permissions = True
	settings.save()
	frappe.db.commit()
	return {"ok": True, "version": new_version, "segment_count": len(segments),
			"warnings": check["warnings"], "version_doc": ver.name}


def list_schema_versions(company: str) -> list[dict]:
	return frappe.get_all(
		"CoA Segment Schema Version",
		filters={"company": company},
		fields=["name", "version", "segment_count", "status", "change_summary",
				"published_by", "published_on"],
		order_by="version desc",
	)


def segment_catalog() -> list[dict]:
	"""Selectable segment sources for the manager UI."""
	return [
		{"segment_type": t, "category": cat}
		for t, cat in [
			("Company", "Organizational"), ("Branch", "Organizational"),
			("Activity", "Organizational"), ("Department", "Organizational"),
			("Business Unit", "Organizational"),
			("Project", "Project"), ("Contract", "Project"),
			("Account Type", "Accounting"), ("Sub Account Type", "Accounting"),
			("Account Class", "Accounting"), ("Natural Account", "Accounting"),
			("Cost Center", "Analytical"), ("Location", "Analytical"),
			("Fixed", "Accounting"), ("Year", "Accounting"), ("Serial", "Accounting"),
			("Custom Field", "Analytical"),
		]
	]
