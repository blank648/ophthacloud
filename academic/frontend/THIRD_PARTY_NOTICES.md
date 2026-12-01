# OphthaCloud — Snellen chart attribution

## Source

- **Work:** *Snellen chart.svg*
- **Author / uploader:** Jeff Dahl
- **Source page:** https://commons.wikimedia.org/wiki/File:Snellen_chart.svg
- **Original vector file:** https://upload.wikimedia.org/wikipedia/commons/9/9f/Snellen_chart.svg
- **Author page:** https://commons.wikimedia.org/wiki/User:Jeff_Dahl
- **Source basis:** Wikimedia Commons describes the SVG as Jeff Dahl's own work based on a public-domain document.
- **Retrieved:** 28 November 2026
- **Source SHA-1:** `d519d2990c9c1164936f137d4609ff3ed061bc66` (verified against the checksum published on Wikimedia Commons).

## Selected license

**Creative Commons Attribution-ShareAlike 3.0 Unported (CC BY-SA 3.0)**  
License: https://creativecommons.org/licenses/by-sa/3.0/  
Legal code: https://creativecommons.org/licenses/by-sa/3.0/legalcode

The source is dual-licensed on Commons under CC BY-SA 3.0 and the GNU Free Documentation License, version 1.2 or later. CC BY-SA 3.0 is the selected license for this reuse.

The chart component and the modifications to it are provided under CC BY-SA 3.0. Attribution, a license link and an indication of modifications must accompany distribution as required by that license. If the integrated mascot is distributed as an adaptation of the chart, the applicable ShareAlike requirement must be respected. The inclusion of the chart does not imply endorsement of OphthaCloud by Jeff Dahl or Wikimedia Commons.

The separate eagle-only `ophthacloud-logo-head.svg` and `ophthacloud-favicon.svg` do not incorporate the Wikimedia chart.

## Modifications in `ophthacloud-mascot.svg`

- The SVG's complete chart geometry was extracted from the downloaded source; all **82 original path data (`d`) values**, the white paper rectangle and source-space transforms are preserved. The original optotypes, acuity labels, numbers and two divider-bar shapes are included, not recreated using a font.
- The native page size is 1303.2626 × 1624.4054 SVG units. The chart is scaled uniformly to approximately 316.107 × 394 units in the mascot, preserving its original aspect ratio (no stretching or cropping of the source lettering).
- The page is centred beneath the existing beak grip. Its width is increased relative to the narrower placeholder on the approved mascot so the source aspect ratio and previous chart height can both be maintained.
- For the approved OphthaCloud palette, the original black fills and strokes are recolored to `#2E333C`; the original green and red divider bars are recolored to `#F48FB1` and `#F8BBD0` respectively. The paper remains `#FFFFFF`. The source geometry and stroke widths are unchanged.
- The chart is layered behind the beak and approved head and in front of the eagle's body. All source rendering elements use local vector geometry. Original editor-specific non-rendering metadata and unused definitions are removed, and IDs are prefixed `oc-mascot-chart-` to prevent collisions. Attribution and license information are included in SVG metadata.

The integrated chart is an illustrative mascot element, not a calibrated clinical visual-acuity test.

## Suggested credit

*Snellen chart.svg* by Jeff Dahl, via Wikimedia Commons, licensed under [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). Recolored and uniformly scaled for the OphthaCloud mascot. Source: https://commons.wikimedia.org/wiki/File:Snellen_chart.svg

## Clinical workspace dependencies

The clinical workspace uses FullCalendar 7.1.5 (standard/free React and DayGrid), its transitive
core/headless-calendar packages, and temporal-polyfill 1.0.9. No Premium/Scheduler
package is included. These packages use the MIT license below. Installed packages
retain their individual license files.

Sources: https://fullcalendar.io/docs/react and https://fullcalendar.io/license

MIT License

Copyright (c) 2026 Adam Shaw

Permission is hereby granted, free of charge, to any person obtaining
a copy of this software and associated documentation files (the
"Software"), to deal in the Software without restriction, including
without limitation the rights to use, copy, modify, merge, publish,
distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so, subject to
the following conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE
LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.


## Radix Select 2.4.1

MIT License

Copyright (c) 2022 WorkOS

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
