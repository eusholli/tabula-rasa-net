## Contrast (WCAG 2.1)

### ink

| Token | Hex | on Panel White | on Panel Gray | on Deep Graphite | on Graphite Raised |
|---|---|---|---|---|---|
| Deep Graphite Ink | `#0B0E14` | 19.32 | 17.86 | 1.00 | 1.12 |
| Readout Gray | `#5B6472` | 5.98 | 5.53 | 3.23 | 2.89 |
| Instrument Line | `#E4E7EC` | 1.24 | 1.15 | 15.58 | 13.93 |
| Rule Gray | `#B7BEC9` | 1.87 | 1.73 | 10.32 | 9.23 |

### action

| Token | Hex | on Panel White | on Panel Gray | on Deep Graphite | on Graphite Raised |
|---|---|---|---|---|---|
| Telemetry Blue | `#2F5CFF` | 5.13 | 4.74 | 3.77 | 3.37 |
| Telemetry Blue Hover | `#1F45D6` | 7.29 | 6.74 | 2.65 | 2.37 |
| Ignition Amber | `#FF5A1F` | 3.12 | 2.88 | 6.19 | 5.54 |

### on_contrast

| Token | Hex | on Panel White | on Panel Gray | on Deep Graphite | on Graphite Raised |
|---|---|---|---|---|---|
| On Graphite | `#FFFFFF` | 1.00 | 1.08 | 19.32 | 17.26 |
| On Graphite Muted | `#B7BEC9` | 1.87 | 1.73 | 10.32 | 9.23 |
| Telemetry Blue Light | `#7D9BFF` | 2.62 | 2.43 | 7.36 | 6.58 |

### Surface separation

| A | B | Ratio | Separable without a border |
|---|---|---|---|
| Panel White | Panel Gray | 1.08 | no, needs a 3:1 border |
| Panel White | Deep Graphite | 19.32 | yes |
| Panel White | Graphite Raised | 17.26 | yes |
| Panel Gray | Deep Graphite | 17.86 | yes |
| Panel Gray | Graphite Raised | 15.97 | yes |
| Deep Graphite | Graphite Raised | 1.12 | no, needs a 3:1 border |

### Traps: passes for large text and icons, fails for body copy

- **Ignition Amber** `#FF5A1F` on Panel White: 3.12. Legal for large text, icons and borders. Never body copy, never form labels.

### Required pairs

| Foreground | Background | Requirement | Ratio | Result | Note |
|---|---|---|---|---|---|
| Deep Graphite Ink | Panel White | AAA normal text (>= 7.0) | 19.32 | pass | headings |
| Readout Gray | Panel White | AA normal text (>= 4.5) | 5.98 | pass | body copy |
| Readout Gray | Panel Gray | AA normal text (>= 4.5) | 5.53 | pass | body copy on sunken |
| Telemetry Blue | Panel White | AA normal text (>= 4.5) | 5.13 | pass | links |
| On Graphite | Telemetry Blue | AA normal text (>= 4.5) | 5.13 | pass | primary button label |
| On Graphite | Deep Graphite | AA normal text (>= 4.5) | 19.32 | pass | body on contrast |
| On Graphite Muted | Deep Graphite | non-text contrast (>= 3.0) | 10.32 | pass | secondary on contrast |
| Telemetry Blue Light | Deep Graphite | AA normal text (>= 4.5) | 7.36 | pass | links on contrast |
| Readout Gray | Panel White | non-text contrast (>= 3.0) | 5.98 | pass | control borders (border-strong) |

