// Renders the generated regions of index.html from data/portfolio.json.
//
//   node scripts/build.mjs          rewrite index.html in place
//   node scripts/build.mjs --check  exit 1 if index.html is out of date
//
// The site is deployed as static files with no build step, so the generated
// markup is committed. Each region sits between
//   <!-- generated:NAME -->  and  <!-- /generated:NAME -->
// and everything outside those markers is left untouched.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { STACK_ICON_RULES, STACK_ICON_SPRITE, stackIconFor, symbolId } from "./stack-icons.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const INDEX = resolve(ROOT, "index.html");
const DATA = resolve(ROOT, "data/portfolio.json");
const SITE_ORIGIN = "https://mj-kang.com";

const escapeHtml = (text) =>
    String(text)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

const absoluteUrl = (href) =>
    href.startsWith("/") ? `${SITE_ORIGIN}${href}` : href;

const isExternal = (href) => /^https?:/.test(href);

// Hosts that refuse to be framed (X-Frame-Options: DENY), so a project hosted
// there can never offer the in-popup live demo.
const FRAME_BLOCKED_HOSTS = new Set([
    "github.com",
    "testflight.apple.com",
    "apps.apple.com",
]);

const PROJECT_KEYS = new Set([
    "id",
    "title",
    "description",
    "href",
    "cta",
    "kind",
    "domain",
    "status",
    "image",
    "screenshot",
    "screenshotAlt",
    "embed",
    "embedUrl",
    "embedLabel",
    "embedType",
    "collection",
    "detail",
]);

// "work" is the curated Selected Works grid; "playground" is the compact
// section for single-page toys, simulations and calculators.
const COLLECTIONS = new Set(["work", "playground"]);

const collectionOf = (project) => project.collection || "work";

const DETAIL_KEYS = new Set([
    "pitch",
    "problem",
    "features",
    "tryThis",
    "tryThisHeading",
    "stack",
    "links",
    "sources",
]);

// Caps keep the popup's narrative column readable; a list outside its range
// usually means the copy wants another pass rather than a wider layout.
const TEXT_LIMITS = { pitch: 240, problem: 480, tryThisHeading: 40, embedLabel: 24 };
const LIST_LIMITS = {
    features: { min: 2, max: 5, length: 180 },
    tryThis: { min: 1, max: 4, length: 180 },
    stack: { min: 1, max: 8, length: 40 },
    links: { min: 1, max: 3 },
    sources: { min: 1, max: 12 },
};

const isText = (value) => typeof value === "string" && value.trim() !== "";

const isSafeHref = (href) => isText(href) && /^(https:\/\/|\/)/.test(href);

const hostOf = (href) => (isExternal(href) ? new URL(href).hostname : null);

/** Collects every problem in the data at once, so one build run reports the
 *  whole list instead of failing on the first typo. */
const validatePortfolio = (data) => {
    const errors = [];
    const seenIds = new Set();

    data.projects.forEach((project, index) => {
        const where = `projects[${index}] (${project.id || project.title || "?"})`;
        const fail = (message) => errors.push(`${where}: ${message}`);

        for (const key of Object.keys(project)) {
            if (!PROJECT_KEYS.has(key)) fail(`unknown key "${key}"`);
        }

        if (project.collection !== undefined && !COLLECTIONS.has(project.collection)) {
            fail(`collection must be one of ${[...COLLECTIONS].join(", ")}`);
        }

        const playground = collectionOf(project) === "playground";

        // A playground entry is a small thing to open and play with, so it
        // needs less metadata: cta defaults to "Open" and domain is optional.
        const requiredKeys = playground
            ? ["title", "description", "href", "kind", "status", "image"]
            : ["title", "description", "href", "cta", "kind", "domain", "status", "image"];

        for (const key of requiredKeys) {
            if (!isText(project[key])) fail(`${key} must be a non-empty string`);
        }

        for (const key of ["cta", "domain"]) {
            if (playground && project[key] !== undefined && !isText(project[key])) {
                fail(`${key} must be a non-empty string when set`);
            }
        }

        if (project.screenshot !== undefined && !isText(project.screenshot)) {
            fail("screenshot must be a non-empty local JPEG path");
        }
        if (project.screenshotAlt !== undefined &&
            (!isText(project.screenshotAlt) || !isText(project.screenshot))) {
            fail("screenshotAlt must be non-empty text and requires a screenshot");
        }

        if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(project.id || "")) {
            fail("id must be a kebab-case slug");
        } else if (seenIds.has(project.id)) {
            fail(`duplicate id "${project.id}"`);
        } else {
            seenIds.add(project.id);
        }

        if (typeof project.embed !== "boolean") {
            fail("embed must be true or false");
        }

        if (project.embedType !== undefined &&
            (project.embedType !== "video" || !project.embed || !project.embedUrl)) {
            fail('embedType must be "video" with embed: true and an embedUrl');
        }

        if (project.embedUrl !== undefined && !isSafeHref(project.embedUrl)) {
            fail("embedUrl must start with https:// or /");
        }

        const embedHost = hostOf(project.embedUrl || project.href || "");
        if (project.embed === true && FRAME_BLOCKED_HOSTS.has(embedHost)) {
            fail(`${embedHost} refuses to be framed, so embed must be false`);
        }

        if (project.embedLabel !== undefined && (!isText(project.embedLabel) || project.embedLabel.length > TEXT_LIMITS.embedLabel)) {
            fail(`embedLabel must be a non-empty string of at most ${TEXT_LIMITS.embedLabel} characters`);
        }

        const { detail } = project;

        if (detail === undefined) {
            return;
        }

        for (const key of Object.keys(detail)) {
            if (!DETAIL_KEYS.has(key)) fail(`unknown key "detail.${key}"`);
        }

        if (!isText(detail.pitch)) {
            fail("detail.pitch is required");
        }

        for (const [key, limit] of Object.entries(TEXT_LIMITS)) {
            if (key === "embedLabel" || detail[key] === undefined) continue;
            if (!isText(detail[key])) fail(`detail.${key} must be a non-empty string`);
            else if (detail[key].length > limit) fail(`detail.${key} is ${detail[key].length} characters (max ${limit})`);
        }

        for (const [key, limit] of Object.entries(LIST_LIMITS)) {
            const list = detail[key];
            if (list === undefined) {
                if (key === "sources") fail("detail.sources is required so every claim can be traced");
                continue;
            }
            if (!Array.isArray(list) || list.length < limit.min || list.length > limit.max) {
                fail(`detail.${key} must be a list of ${limit.min}–${limit.max} items`);
                continue;
            }
            list.forEach((item, itemIndex) => {
                const label = `detail.${key}[${itemIndex}]`;
                if (key === "links") {
                    if (!isText(item?.label) || !isSafeHref(item?.href)) {
                        fail(`${label} needs a label and an https:// or / href`);
                    }
                } else if (!isText(item)) {
                    fail(`${label} must be a non-empty string`);
                } else if (limit.length && item.length > limit.length) {
                    fail(`${label} is ${item.length} characters (max ${limit.length})`);
                }
            });
        }
    });

    const builderProjects = Array.isArray(data.builderProjects) ? data.builderProjects : [];
    builderProjects.forEach((project, index) => {
        const where = `builderProjects[${index}]`;
        if (!isText(project?.group) || !isText(project?.title) || !isText(project?.description) || !isText(project?.stack)) {
            errors.push(`${where} needs a group, title, description, and stack`);
        }
        if (project?.href !== undefined && !isSafeHref(project.href)) {
            errors.push(`${where} href must start with https:// or /`);
        }
        if (project?.links !== undefined) {
            if (!Array.isArray(project.links)) {
                errors.push(`${where} links must be a list`);
            } else {
                project.links.forEach((link, linkIndex) => {
                    if (!isText(link?.label) || !isSafeHref(link?.href)) {
                        errors.push(`${where} links[${linkIndex}] needs a label and an https:// or / href`);
                    }
                });
            }
        }
    });

    if (!isText(data.lean?.label) || !isSafeHref(data.lean?.href)) {
        errors.push("lean needs a label and an https:// or / href");
    }

    if (errors.length) {
        console.error(`data/portfolio.json has ${errors.length} problem(s):`);
        errors.forEach((error) => console.error(`  - ${error}`));
        process.exit(1);
    }
};

const jpegSizes = new Map();

/** Reads the pixel size from a JPEG's SOF marker so width/height attributes
 *  never drift from the files on disk. */
const jpegSize = (path) => {
    if (!jpegSizes.has(path)) {
        jpegSizes.set(path, readJpegSize(path));
    }

    return jpegSizes.get(path);
};

const readJpegSize = (path) => {
    const bytes = readFileSync(resolve(ROOT, path));

    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
        throw new Error(`${path} is not a JPEG`);
    }

    let offset = 2;

    while (offset < bytes.length) {
        if (bytes[offset] !== 0xff) {
            offset += 1;
            continue;
        }

        const marker = bytes[offset + 1];

        if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
            return {
                height: bytes.readUInt16BE(offset + 5),
                width: bytes.readUInt16BE(offset + 7),
            };
        }

        offset += 2 + bytes.readUInt16BE(offset + 2);
    }

    throw new Error(`${path}: no SOF marker found`);
};

const indent = (level) => "    ".repeat(level);

const lines = (level, ...rows) =>
    rows
        .flat()
        .filter((row) => row !== null)
        .map((row) => (row === "" ? "" : indent(level) + row))
        .join("\n");

const externalLinkAttributes = (href) =>
    isExternal(href) ? ` target="_blank" rel="noopener noreferrer" aria-describedby="project-detail-new-tab"` : "";

const externalMark = (href) =>
    isExternal(href) ? ` <span aria-hidden="true">↗</span>` : "";

/** A short, URL-bar style label: "reader.mj-kang.com",
 *  "github.com/mjkang-estrella/soma-context", "mj-kang.com/jeonse". */
const displayHost = (href) => {
    const url = new URL(href, SITE_ORIGIN);
    const host = url.hostname.replace(/^www\./, "");
    return `${host}${url.pathname.replace(/\/$/, "")}`;
};

const ctaOf = (project) => project.cta || "Open";

const renderProjectCard = (project) => {
    if (collectionOf(project) === "playground") {
        return renderPlaygroundCard(project);
    }

    const flat = jpegSize(project.image);
    const external = isExternal(project.href);
    // With a detail popup the card explains before it launches; without one
    // it still goes straight to the project, so it keeps the project's CTA.
    const cardCta = project.detail ? "Explore" : ctaOf(project);

    return lines(
        4,
        `<li class="project-item">`,
        `<a`,
        `    href="${escapeHtml(project.href)}"`,
        `    class="project-card"`,
        `    data-reveal`,
        project.detail ? `    data-project-id="${escapeHtml(project.id)}"` : null,
        `    data-kind="${escapeHtml(project.kind)}"`,
        `    data-domain="${escapeHtml(project.domain)}"`,
        `    data-status="${escapeHtml(project.status)}"`,
        external ? `    target="_blank"` : null,
        external ? `    rel="noopener noreferrer"` : null,
        `>`,
        `    <span class="project-media">`,
        `        <img`,
        `            src="${escapeHtml(project.image)}"`,
        `            class="project-image project-image--flat"`,
        `            alt=""`,
        `            width="${flat.width}"`,
        `            height="${flat.height}"`,
        `            loading="lazy"`,
        `            decoding="async"`,
        `        />`,
        `    </span>`,
        `    <div class="project-info">`,
        `        <h3 class="project-title">${escapeHtml(project.title)}</h3>`,
        `        <p class="project-desc">${escapeHtml(project.description)}</p>`,
        `        <span class="project-link">${escapeHtml(cardCta)}</span>`,
        `    </div>`,
        `</a>`,
        `</li>`
    );
};

/** A compact row for the Playground section: square thumbnail, kind label,
 *  title and a description clamped to two lines (one on phones). The kind
 *  label follows the title in the source so the link's accessible name
 *  starts with the project; CSS lifts it above the title. It shares
 *  .project-card so the popup, hover and machine-view code treat it like
 *  any other project. */
const renderPlaygroundCard = (project) => {
    const flat = jpegSize(project.image);
    const external = isExternal(project.href);

    return lines(
        4,
        `<li class="project-item">`,
        `<a`,
        `    href="${escapeHtml(project.href)}"`,
        `    class="project-card project-card--compact"`,
        `    data-reveal`,
        project.detail ? `    data-project-id="${escapeHtml(project.id)}"` : null,
        `    data-collection="playground"`,
        `    data-kind="${escapeHtml(project.kind)}"`,
        project.domain ? `    data-domain="${escapeHtml(project.domain)}"` : null,
        `    data-status="${escapeHtml(project.status)}"`,
        external ? `    target="_blank"` : null,
        external ? `    rel="noopener noreferrer"` : null,
        `>`,
        `    <span class="project-media">`,
        `        <img`,
        `            src="${escapeHtml(project.image)}"`,
        `            class="project-image project-image--flat"`,
        `            alt=""`,
        `            width="${flat.width}"`,
        `            height="${flat.height}"`,
        `            loading="lazy"`,
        `            decoding="async"`,
        `        />`,
        `    </span>`,
        `    <div class="project-info">`,
        `        <h3 class="project-title">${escapeHtml(project.title)}</h3>`,
        `        <span class="project-kind">${escapeHtml(project.kind)}</span>`,
        `        <p class="project-desc">${escapeHtml(project.description)}</p>`,
        `    </div>`,
        `</a>`,
        `</li>`
    );
};

// data-detail-field lets the Copy-markdown export read a section without
// depending on its visible heading.
const detailSection = (field, heading, body, className = "") => [
    `<section class="project-detail__section${className}" data-detail-field="${field}">`,
    `    <h3 class="project-detail__heading">${escapeHtml(heading)}</h3>`,
    ...body.map((row) => `    ${row}`),
    `</section>`,
];

const detailList = (tag, className, items) => [
    `<${tag} class="${className}">`,
    ...items.map((item) => `    <li>${escapeHtml(item)}</li>`),
    `</${tag}>`,
];

/** One "Built with" entry: the tool's brand mark from the shared sprite when
 *  scripts/stack-icons.mjs knows it, otherwise the name alone. */
const stackItem = (label) => {
    const slug = stackIconFor(label);
    const logo = slug
        ? `<svg class="project-detail__logo" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="${STACK_ICON_SPRITE}#${symbolId(slug)}" /></svg>`
        : "";
    return `    <li class="project-detail__tech">${logo}<span>${escapeHtml(label)}</span></li>`;
};

const githubIcon = `<svg viewBox="0 0 16 16" width="20" height="20" fill="currentColor" aria-hidden="true" focusable="false"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z" /></svg>`;

const renderDetailLink = (link, project) => {
    if (hostOf(link.href) === "github.com") {
        const label = escapeHtml(link.label === "Source" ? `${project.title} source on GitHub` : `${link.label} on GitHub`);
        return `    <a class="project-detail__secondary project-detail__github" href="${escapeHtml(link.href)}"${externalLinkAttributes(link.href)} aria-label="${label}" title="${label}">${githubIcon}</a>`;
    }
    return `    <a class="project-detail__secondary" href="${escapeHtml(link.href)}"${externalLinkAttributes(link.href)}>${escapeHtml(link.label)}${externalMark(link.href)}</a>`;
};

/** The popup body for one project. It lives in an inert <template>, so none
 *  of it renders or loads until the dialog clones it. The dialog assigns the
 *  ids that aria-labelledby/-describedby point at, keeping the source free of
 *  duplicate ids. */
const renderProjectDetail = (project) => {
    const { detail } = project;
    const flat = jpegSize(project.image);
    // The artwork is already cached from the card, so it paints at once and
    // the screenshot covers it when it arrives. Without a screenshot the
    // artwork is the popup's picture.
    const screenshot = project.screenshot ? jpegSize(project.screenshot) : null;
    const embedSrc = project.embedUrl || project.href;
    const stageHref = project.embed ? embedSrc : project.href;
    const isVideo = project.embedType === "video";
    const openLabel = isVideo ? "Open video" : "Open full site";
    const title = escapeHtml(project.title);

    // Right column: the story, read top to bottom. Without a written problem
    // the pitch stands on its own as an overview rather than a "solution".
    const narrative = [
        ...(detail.problem
            ? detailSection("problem", "Problem", [
                  `<p class="project-detail__text">${escapeHtml(detail.problem)}</p>`,
              ])
            : []),
        ...detailSection("pitch", detail.problem ? "Solution" : "Overview", [
            `<p class="project-detail__text project-detail__pitch" data-project-detail-pitch>${escapeHtml(detail.pitch)}</p>`,
        ]),
        ...(detail.features
            ? detailSection(
                  "features",
                  "Details",
                  detailList("ul", "project-detail__list", detail.features)
              )
            : []),
        ...(detail.tryThis
            ? detailSection(
                  "tryThis",
                  detail.tryThisHeading || "How to try it",
                  detailList("ol", "project-detail__steps", detail.tryThis)
              )
            : []),
    ];

    const liveControls = project.embed
        ? [
              `    <span class="project-detail__tools" data-project-detail-tools hidden>`,
              `        <button class="project-detail__tool" type="button" data-project-detail-restart>Restart</button>`,
              ...(!isVideo ? [`        <button class="project-detail__tool" type="button" data-project-detail-exit>Exit demo</button>`] : []),
              `    </span>`,
          ]
        : [];

    const tryButton = project.embed && !isVideo
        ? [
              `    <button class="project-detail__try" type="button" data-project-detail-try>`,
              `        <span class="project-detail__try-icon" aria-hidden="true"></span>`,
              `        ${escapeHtml(project.embedLabel || "Try it here")}`,
              `    </button>`,
          ]
        : [];

    // Left column: what it looks like, what it is made of, where to go next.
    const stage = [
        `<div class="project-detail__stage"${project.embed ? ` data-embed-src="${escapeHtml(embedSrc)}"` : ""}${isVideo ? ' data-embed-type="video"' : ""}>`,
        `    <div class="project-detail__toolbar">`,
        `        <span class="project-detail__address" translate="no">${escapeHtml(displayHost(stageHref))}</span>`,
        liveControls.map((row) => `    ${row}`),
        project.embed ? `        <a class="project-detail__open" href="${escapeHtml(stageHref)}"${externalLinkAttributes(stageHref)}>${escapeHtml(openLabel)}${externalMark(stageHref)}</a>` : null,
        `    </div>`,
        `    <div class="project-detail__viewport">`,
        ...(!isVideo ? [
            `        <figure class="project-detail__media" data-project-detail-media>`,
            `            <img`,
            `                class="project-detail__image project-detail__image--flat"`,
            `                src="${escapeHtml(project.image)}"`,
            screenshot ? `                alt=""` : `                alt="Artwork for ${title}"`,
            screenshot ? `                aria-hidden="true"` : null,
            `                width="${flat.width}"`,
            `                height="${flat.height}"`,
            `                decoding="async"`,
            `            />`,
            ...(screenshot ? [
                `            <img`,
                `                class="project-detail__image project-detail__image--detail project-detail__image--screenshot"`,
                `                src="${escapeHtml(project.screenshot)}"`,
                `                alt="${escapeHtml(project.screenshotAlt || `Screenshot of ${project.title}`)}"`,
                `                width="${screenshot.width}"`,
                `                height="${screenshot.height}"`,
                `                decoding="async"`,
                `            />`,
            ] : []),
            `        </figure>`,
        ] : []),
        project.embed ? `        <p class="project-detail__status" role="status" data-project-detail-status></p>` : null,
        `    </div>`,
        `</div>`,
    ];

    const aside = [
        ...stage.flat().filter((row) => row !== null),
        ...tryButton.map((row) => row.slice(4)),
        ...(detail.stack
            ? detailSection(
                  "stack",
                  "Built with",
                  [`<ul class="project-detail__stack">`, ...detail.stack.map(stackItem), `</ul>`],
                  " project-detail__section--stack"
              )
            : []),
        `<div class="project-detail__actions">`,
        `    <a class="project-detail__cta" href="${escapeHtml(project.href)}"${externalLinkAttributes(project.href)}>${escapeHtml(ctaOf(project))}${externalMark(project.href)}</a>`,
        ...(detail.links || []).map((link) => renderDetailLink(link, project)),
        `</div>`,
    ];

    return lines(
        2,
        `<template data-project-detail="${escapeHtml(project.id)}">`,
        `    <header class="project-detail__header">`,
        `        <h2 class="project-detail__title" data-project-detail-title>${title}</h2>`,
        `        <p class="project-detail__summary">${escapeHtml(project.description)}</p>`,
        `    </header>`,
        `    <div class="project-detail__aside">`,
        aside.map((row) => `        ${row}`),
        `    </div>`,
        `    <div class="project-detail__narrative" role="region" tabindex="0" aria-label="About ${title}">`,
        narrative.map((row) => `        ${row}`),
        `    </div>`,
        `</template>`
    );
};

const dateSeparator = "—";
const hasDateLabel = (item) => typeof item.dateLabel === "string";
const timelineDate = (item) => hasDateLabel(item)
    ? item.dateLabel.replace(/\n/g, " ").trim()
    : item.season
      ? `${item.from} ${item.season}`
      : `${item.from}${dateSeparator}${item.to}`;
const timelineDateHtml = (item) => hasDateLabel(item)
    ? escapeHtml(item.dateLabel).replace(/\n/g, "<br />")
    : `${escapeHtml(item.from)}${item.season ? " " : dateSeparator}<br />${escapeHtml(item.season || item.to)}`;

const renderTimelineItem = (item) => {
    const logoClass =
        item.logoFit === "cover"
            ? "company-logo company-logo--cover"
            : "company-logo";

    return lines(
        6,
        `<li`,
        `    class="timeline-item"`,
        `    data-reveal="line"`,
        `    data-machine-kind="${escapeHtml(item.kind)}"`,
        `    data-machine-label="${escapeHtml(item.label)}"`,
        `>`,
        `    <div class="timeline-date">${timelineDateHtml(item)}</div>`,
        `    <div>`,
        `        <a`,
        `            class="company-link"`,
        `            href="${escapeHtml(item.href)}"`,
        `            target="_blank"`,
        `            rel="noopener noreferrer"`,
        `        >`,
        `            <div class="company-logo-frame is-logo">`,
        `                <img`,
        `                    class="${logoClass}"`,
        `                    src="${escapeHtml(item.logo)}"`,
        `                    alt=""`,
        `                    loading="lazy"`,
        `                    decoding="async"`,
        `                />`,
        `            </div>`,
        `            <span class="company-name">${escapeHtml(item.organization)}</span>`,
        `        </a>`,
        `        <div class="role-title">${escapeHtml(item.title)}</div>`,
        `        <p class="dense-text">${escapeHtml(item.description)}</p>`,
        `    </div>`,
        `</li>`
    );
};

const markdownLink = (label, href) => `[${label}](${absoluteUrl(href)})`;

const paragraph = (text) => `<p>${escapeHtml(text)}</p>`;

const machineTimelineLine = (item) => {
    const date = timelineDate(item);
    const dated = date ? `${date} · ` : "";
    return `- ${dated}${markdownLink(
        item.organization,
        item.href
    )} · ${item.title} · ${item.description}`;
};

const builderProjectTitle = (project) => project.href
    ? `<a href="${escapeHtml(project.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(project.title)}</a>`
    : `<p class="builder-project-name">${escapeHtml(project.title)}</p>`;

const builderProjectExtras = (project) => (project.links || []).map((link) =>
    `<a href="${escapeHtml(link.href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(link.label)}</a>`
);

const renderBuilderProject = (project) =>
    lines(
        7,
        `<li data-reveal="line">`,
        `    ${builderProjectTitle(project)}`,
        ...builderProjectExtras(project).map((link) => `    ${link}`),
        `    <p class="body-text">${escapeHtml(project.description)}</p>`,
        `    <p class="builder-project-stack">${escapeHtml(project.stack)}</p>`,
        `</li>`
    );

const builderGroups = (projects) => {
    const order = [];
    const grouped = new Map();
    for (const project of projects) {
        if (!grouped.has(project.group)) {
            grouped.set(project.group, []);
            order.push(project.group);
        }
        grouped.get(project.group).push(project);
    }
    return order.map((group) => [group, grouped.get(group)]);
};

const renderBuilderProjects = (projects) =>
    builderGroups(projects).map(([group, items]) => [
        `${indent(5)}<section class="builder-group">`,
        `${indent(5)}    <h3 class="meta-label">${escapeHtml(group)}</h3>`,
        `${indent(5)}    <ul class="builder-project-list">`,
        items.map(renderBuilderProject).join("\n"),
        `${indent(5)}    </ul>`,
        `${indent(5)}</section>`,
    ].join("\n")).join("\n");

const machineBuilderLine = (project) => {
    const title = project.href
        ? markdownLink(project.title, project.href)
        : project.title;
    const extras = (project.links || [])
        .map((link) => markdownLink(link.label, link.href))
        .join(" ");
    const extra = extras ? ` · ${extras}` : "";
    return `- ${title}${extra} · ${project.description} · ${project.stack}`;
};

const renderMachineBuilderProjects = (projects) =>
    lines(
        4,
        `<h2>## Projects</h2>`,
        builderGroups(projects).flatMap(([group, items]) => [
            `<h3>### ${group}</h3>`,
            ...items.map((project) => paragraph(machineBuilderLine(project))),
        ])
    );

const renderLean = (lean) =>
    lines(
        5,
        `<p class="body-text" data-reveal="hero-soft">MJ is a main contributor; <a href="${escapeHtml(lean.href)}">${escapeHtml(lean.label)}</a>.</p>`
    );

const renderMachineLean = (lean) =>
    lines(
        4,
        `<h2>## Lean formalization</h2>`,
        paragraph(
            `MJ is a main contributor; ${markdownLink(lean.label, lean.href)}.`
        )
    );

const renderMachineHistory = (timeline) =>
    lines(
        4,
        `<h2>## History</h2>`,
        `<h3>### Experience</h3>`,
        timeline
            .filter((item) => item.kind === "experience")
            .map((item) => paragraph(machineTimelineLine(item))),
        `<h3>### Education</h3>`,
        timeline
            .filter((item) => item.kind === "education")
            .map((item) => paragraph(machineTimelineLine(item)))
    );

const renderMachineWorks = (heading, projects) =>
    lines(
        4,
        `<h2>## ${heading}</h2>`,
        projects.map((project) =>
            paragraph(
                `- ${markdownLink(project.title, project.href)} · ${project.description}`
            )
        )
    );

const renderRegions = (data) => {
    const works = data.projects.filter((project) => collectionOf(project) === "work");
    const playground = data.projects.filter((project) => collectionOf(project) === "playground");

    return {
        "timeline:experience": data.timeline
            .filter((item) => item.kind === "experience")
            .map(renderTimelineItem)
            .join("\n\n"),
        "timeline:education": data.timeline
            .filter((item) => item.kind === "education")
            .map(renderTimelineItem)
            .join("\n\n"),
        projects: works.map(renderProjectCard).join("\n"),
        playground: playground.map(renderProjectCard).join("\n"),
        "project-details": data.projects
            .filter((project) => project.detail)
            .map(renderProjectDetail)
            .join("\n"),
        "machine:history": renderMachineHistory(data.timeline),
        "machine:lean": renderMachineLean(data.lean),
        "machine:builder-projects": renderMachineBuilderProjects(data.builderProjects),
        lean: renderLean(data.lean),
        "builder-projects": renderBuilderProjects(data.builderProjects),
        "machine:works": renderMachineWorks("Selected Works", works),
        "machine:playground": renderMachineWorks("Playground", playground),
    };
};

const applyRegions = (html, regions) => {
    let output = html;

    for (const [name, body] of Object.entries(regions)) {
        const open = `<!-- generated:${name} -->`;
        const close = `<!-- /generated:${name} -->`;
        const start = output.indexOf(open);
        const end = output.indexOf(close);

        if (start === -1 || end === -1 || end < start) {
            throw new Error(`index.html is missing the ${name} markers`);
        }

        const before = output.slice(0, start + open.length);
        const after = output.slice(end);
        const closeIndent = output.slice(output.lastIndexOf("\n", end) + 1, end);
        output = body
            ? `${before}\n${body}\n${closeIndent}${after}`
            : `${before}\n${closeIndent}${after}`;
    }

    return output;
};

/** The popup points at symbols in the committed sprite, so a rule added
 *  without regenerating it would render an empty logo slot. */
const validateStackIcons = () => {
    const sprite = readFileSync(resolve(ROOT, STACK_ICON_SPRITE), "utf8");
    const missing = STACK_ICON_RULES.map(([, slug]) => slug).filter(
        (slug) => !sprite.includes(`id="${symbolId(slug)}"`)
    );

    if (missing.length) {
        console.error(
            `${STACK_ICON_SPRITE} is missing ${missing.join(", ")}. Run \`node scripts/stack-icons.mjs\`.`
        );
        process.exit(1);
    }
};

const data = JSON.parse(readFileSync(DATA, "utf8"));
validatePortfolio(data);
validateStackIcons();
const current = readFileSync(INDEX, "utf8");
const next = applyRegions(current, renderRegions(data));

if (process.argv.includes("--check")) {
    if (next !== current) {
        console.error(
            "index.html is out of date with data/portfolio.json. Run `npm run build` and commit the result."
        );
        process.exit(1);
    }

    console.log("index.html matches data/portfolio.json");
} else if (next === current) {
    console.log("index.html already up to date");
} else {
    writeFileSync(INDEX, next);
    console.log("index.html regenerated");
}
