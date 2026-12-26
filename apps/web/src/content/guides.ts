import type { Locale } from "../i18n.ts";
import { documents } from "./documents.ts";

type Copy = { title: string; lead: string; description: string; body: string };
export type GuideContent = { path: string } & Record<Locale, Copy>;

function copy(folder: string, slug: string, zh: boolean): Copy {
	const found = documents(folder, zh).find((each) => each.slug === slug);
	const { title, lead, description } = found?.meta ?? {};
	if (!found || !title || !lead || !description) {
		throw new Error(`${folder}/${slug} needs title, lead and description.`);
	}
	return { title, lead, description, body: found.body };
}

function guide(slug: string, folder = "guides"): GuideContent {
	return { path: `/${slug}`, en: copy(folder, slug, false), zh: copy(folder, slug, true) };
}

export const WEBHOOKS = guide("test-webhooks-locally");
export const PHONE = guide("test-localhost-on-phone");
export const DEV_SERVERS = guide("share-vite-nextjs-dev-server");

export const ABUSE = guide("abuse", "pages");

export const GUIDES = [WEBHOOKS, PHONE, DEV_SERVERS];
