# Settings

Manage your account and configure the defaults for new reports. Open it from the user dropdown in
the navbar. The main areas:

- **[Account](#account)**: your display name and password.
- **[Clients](#clients)**: a reusable list of client names.
- **[Defaults](#defaults)**: severities, statuses, finding fields, sections, metadata.
- **[AI](#ai)**: provider and key for AI drafting.
- **[MCP Access](#mcp-access)**: a token for connecting an AI client.

## Account

Change your **display name** (shown in the navbar, assignments, and activity) and your
**password** (enter the current one, then the new one twice, 6 or more characters, with show/hide
toggles). Your username is fixed.

## Clients

A saved list of client names you can pick when creating reports, so you never retype them.

- **Add** a name with **Add Client**.
- **Rename** by clicking a name; it updates every report using that client. Renaming into an
  existing name **merges** them.
- **Delete** via the ⋯ menu.

The list also includes any client names already used on existing reports.

## Defaults

> [!NOTE]
> **Admin only.** Admins edit these; Editors and Viewers can view but not change them.

These are the templates applied when a **new** report is created. Changing them is **never
retroactive**.

### Severity colors

Recolor and relabel the five severities: **Critical**, **High**, **Medium**, **Low**, and
**Info**. Click a color circle to pick
a swatch or enter a hex value, and edit the label text to rename (e.g. *Info* to *Informational*).
The underlying keys (`critical`, `high`, and so on) are fixed.

### Report statuses

The status options shown when editing a report. Defaults: **Draft** (purple), **In Review**
(orange), **Complete** (green). **Add Status** (label + color) or delete via the ⋯ menu, and
changes save automatically.

### Finding fields

The rich-text fields that appear under each finding.

| Field | Key |
|-------|-----|
| Description | `description` |
| Details | `details` |
| Impact | `impact` |
| Remediation | `remediation` |

**Add Field** to create one (the key auto-generates as lowercase-with-underscores); delete via
the ⋯ menu. Expand a field to add a **per-field AI prompt** that tells AI drafting what
that field should contain; default sections take the same per-section prompt.

> [!TIP]
> **These become export variables.** Every finding field is available as a template variable in DOCX exports. See
> [Template Syntax](template-syntax.md).

### Default sections & metadata

- **Default sections**: auto-created in new reports (Executive Summary, Scope, Methodology,
  Findings Summary, Recommendations). Add or remove from the list.
- **Default metadata fields**: the key/value pairs on the Metadata tab. Defaults are Assessment
  Date (Date), Report Version (Text), and Assessor (Text). Each is **Text** or **Date**.

> [!NOTE]
> **Names become snake_case variables.** A metadata field named *Assessment Date* is available in templates as `{{assessment_date}}`.

## AI

Pick a provider and, where needed, supply your own key. Keys are **encrypted at rest** and shown
masked once saved.

| Provider | Notes |
|----------|-------|
| **Ollama** | Local model with no API key; nothing leaves your machine |
| **OpenAI** | Your OpenAI API key |
| **Claude (Anthropic)** | Your Anthropic API key |
| **Google Gemini** | Your Gemini API key |

Once configured, an **AI** action appears on section and finding fields to draft or polish content
using your report's context. Drafts are yours to edit, accept, or regenerate.

> [!TIP]
> **Privacy.** Content is sent to the provider you choose. For fully local AI where nothing leaves the box, use
> **Ollama**.

## MCP Access

Generate a personal token that lets an AI client such as Claude Desktop, Cursor, or Claude Code
work with your reports through NullReport's MCP server. The token is shown once; generating a new
one, or clicking **Revoke**, invalidates the old one. See [AI client access (MCP)](mcp.md).

## Not configured here

- **Keyboard shortcuts** live in a popover inside the editor. See
  [Search & Navigation](search-and-navigation.md).
