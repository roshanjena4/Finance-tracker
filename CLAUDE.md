## Mandatory Project Documentation

Before implementing any feature, read:

1. docs/MASTER_REQUIREMENTS.md
   - Complete application requirements.
   - Business rules and functional specifications.
   - Security and architecture requirements.

2. docs/DATABASE_SCHEMA.md
   - Required when designing, implementing or modifying database features.

3. docs/UI_DESIGN_GUIDELINES.md
   - Required when designing, implementing or modifying UI.

## Greenfield UI Development

This application has no pre-existing design system.

When implementing the first UI:

- Use the /hallmark skill.
- Establish the initial visual identity and design system.
- Define reusable design tokens and components.
- Establish navigation and application layout.
- Document design decisions in UI_DESIGN_GUIDELINES.md.
- Do not assume existing UI patterns or components exist.

For subsequent UI development:

- Follow the established design system.
- Reuse existing components and design tokens.
- Do not introduce inconsistent visual patterns.
- Update documentation when approved design decisions change.

## Conflict Resolution

MASTER_REQUIREMENTS.md is authoritative for application
functionality and business requirements.

DATABASE_SCHEMA.md defines the approved database structure.

UI_DESIGN_GUIDELINES.md defines the approved visual
design system.

Never sacrifice security, data integrity or business
functionality for visual appearance.
