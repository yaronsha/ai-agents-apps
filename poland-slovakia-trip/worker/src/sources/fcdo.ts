// UK Foreign Office travel advice for the trip's countries, via the GOV.UK Content API. Free, no key.
import type { Country } from "@trip/shared";
import { getJson } from "./http";

interface Content {
  public_updated_at: string;
  description?: string;
  details?: { change_description?: string };
}

export const ADVISORY_SLUG: Record<Country, string> = { PL: "poland", SK: "slovakia" };

export interface Advisory {
  country: Country;
  updatedAt: string;
  description: string;
  url: string;
}

export async function fetchAdvisory(country: Country): Promise<Advisory> {
  const path = `foreign-travel-advice/${ADVISORY_SLUG[country]}`;
  const c = await getJson<Content>(`https://www.gov.uk/api/content/${path}`);
  return {
    country,
    updatedAt: c.public_updated_at,
    description: c.details?.change_description ?? c.description ?? "",
    url: `https://www.gov.uk/${path}`,
  };
}
