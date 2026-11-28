/**
 * SEO tools.
 * @module
 */

import { formatISO } from "#src/date.js"
import {
  ContactRole,
  ScheduleEventStatus,
  type Address,
  type Amenity,
  type Contact,
  type Image,
  type Location,
  type OccurrenceLocation,
  type Profile,
  type ScheduleEvent,
  type ScheduleItem,
  type ScheduleItemOccurrence,
  type Vendor,
} from "#src/types.js"
import type { Dayjs } from "dayjs"
import type { JSX } from "react/jsx-runtime"

const SchemaOrgContext = "http://schema.org"

export type JSONLD = Readonly<
  {
    "@context"?: string | undefined
    "@id"?: string | undefined
    "@type"?: string | undefined
    name?: string | undefined
    description?: string | undefined
    url?: string | readonly string[] | undefined
  } & { [K in string]?: unknown }
>

export type JSONLDBuilder = (occ: ScheduleItemOccurrence) => JSONLD | undefined

export const getMetaElements = (
  item: ScheduleItem,
  resolveProfile: (contact: Contact) => Profile | null | undefined,
): JSX.IntrinsicElements["meta"][] => {
  const els: JSX.IntrinsicElements["meta"][] = []

  if (item.description) {
    els.push({
      name: "description",
      content: item.description,
    })
    els.push({
      property: "og:description",
      content: item.description,
    })
  }

  if (item.name) {
    els.push({
      property: "og:title",
      content: item.name,
    })
  }

  if (item.type == "event") {
    const img = getIcon(item, resolveProfile)
    if (img) {
      els.push({
        property: "og:image",
        content: img.url,
      })
    }
  }

  return els
}

export const makeJSONLDBuilder = (opts: {
  getId: (occ: ScheduleItemOccurrence) => string | null | undefined
  getProfile: (contact: Contact) => Profile | null | undefined
  getLocation: (loc: OccurrenceLocation) => Location | null | undefined
  defaultStartDate: Dayjs
  defaultEndDate: Dayjs
  timeZone: string
}): JSONLDBuilder => {
  const { getId, getProfile, getLocation, timeZone } = opts

  const formatDate = (d: Dayjs) => formatISO(d.tz(timeZone))

  const getProfileJSONLD = (p: Profile): JSONLD => {
    return {
      "@context": SchemaOrgContext,
      "@type": "Person",
      name: p.name,
      description: p.description,
      url: flatten(p.urls),
      // TODO: icon
    }
  }

  const getAddressJSONLD = (addr: Address): JSONLD => {
    return {
      "@context": SchemaOrgContext,
      "@type": "PostalAddress",
      streetAddress: addr.streetAddress,
      extendedAddress: addr.extendedAddress,
      postOfficeBoxNumber: addr.postOfficeBoxNumber,
      addressLocality: addr.addressLocality,
      addressRegion: addr.addressRegion,
      addressCountry: addr.addressCountry,
      postalCode: addr.postalCode,
    }
  }

  const getLocationJSONLD = (loc: Location): JSONLD => {
    return {
      "@context": SchemaOrgContext,
      "@type": "Place",
      name: loc.name,
      description: loc.description,
      url: flatten(loc.urls),
      address: loc.address ? getAddressJSONLD(loc.address) : undefined,
    }
  }

  const getEventJSONLD = (eventOcc: ScheduleItemOccurrence<ScheduleEvent>): JSONLD => {
    const startDate = eventOcc.startDate ?? opts.defaultStartDate
    const endDate = eventOcc.endDate ?? opts.defaultEndDate

    const organizers = []
    const performers = []

    for (const ct of eventOcc.item.contacts) {
      const profile = getProfile(ct)
      if (profile) {
        if (ct.role == ContactRole.organizer) {
          organizers.push(getProfileJSONLD(profile))
        } else {
          performers.push(getProfileJSONLD(profile))
        }
      }
    }

    const locs = []

    for (const loc of eventOcc.locations) {
      const locObj = getLocation(loc)
      if (locObj) {
        locs.push(getLocationJSONLD(locObj))
      }
    }

    return {
      "@context": SchemaOrgContext,
      "@type": "ConferenceEvent",
      name: eventOcc.item.name || "Event",
      description: eventOcc.item.description,
      startDate: formatDate(startDate),
      endDate: formatDate(endDate),
      organizer: flatten(organizers),
      performer: flatten(performers),
      location: flatten(locs),
      eventStatus: getJSONLDStatus(eventOcc.eventStatus),
    }
  }

  const getVendorJSONLD = (occ: ScheduleItemOccurrence<Vendor>): JSONLD => {
    const startDate = occ.startDate ?? opts.defaultStartDate
    const endDate = occ.endDate ?? opts.defaultEndDate

    const locs = []

    for (const loc of occ.locations) {
      const locObj = getLocation(loc)
      if (locObj) {
        locs.push(getLocationJSONLD(locObj))
      }
    }

    const id = getId(occ)

    return {
      "@context": SchemaOrgContext,
      "@type": "SaleEvent",
      name: occ.item.name || "Vendor",
      description: occ.item.description,
      url: flatten([...(id ? [id] : []), ...occ.item.urls]),
      startDate: formatDate(startDate),
      endDate: formatDate(endDate),
      location: flatten(locs),
      eventStatus: getJSONLDStatus(occ.eventStatus),
    }
  }

  const getAmenityJSONLD = (occ: ScheduleItemOccurrence<Amenity>): JSONLD => {
    const locs = []

    for (const loc of occ.locations) {
      const locObj = getLocation(loc)
      if (locObj) {
        locs.push(getLocationJSONLD(locObj))
      }
    }

    const id = getId(occ)

    return {
      "@context": SchemaOrgContext,
      "@type": "LocalBusiness",
      name: occ.item.name || "Amenity",
      description: occ.item.description,
      url: flatten([...(id ? [id] : []), ...occ.item.urls]),
      location: flatten(locs),
    }
  }

  const builder = (occ: ScheduleItemOccurrence) => {
    switch (occ.item.type) {
      case "event":
        return getEventJSONLD(occ as ScheduleItemOccurrence<ScheduleEvent>)
      case "vendor":
        return getVendorJSONLD(occ as ScheduleItemOccurrence<Vendor>)
      case "amenity":
        return getAmenityJSONLD(occ as ScheduleItemOccurrence<Amenity>)
    }
  }

  return builder
}

function flatten(): undefined
function flatten(obj: undefined): undefined
function flatten(obj: readonly []): undefined
function flatten<T>(obj: readonly [T]): T
function flatten<T>(obj: readonly T[]): readonly T[]
function flatten<T>(obj?: T | readonly T[] | undefined): T | readonly T[] | undefined {
  if (Array.isArray(obj)) {
    if (obj.length == 1) {
      return obj[0]
    } else if (obj.length == 0) {
      return
    }
  }

  return obj
}

const getJSONLDStatus = (status: ScheduleEventStatus) => {
  switch (status) {
    case ScheduleEventStatus.canceled:
      return "http://schema.org/EventCancelled" as const
      break
    case ScheduleEventStatus.scheduled:
    default:
      return "https://schema.org/EventScheduled" as const
      break
  }
}

const getIcon = (
  item: ScheduleItem,
  resolveProfile: (contact: Contact) => Profile | null | undefined,
): Image | undefined => {
  if (item.type == "event") {
    for (const contact of item.contacts) {
      const profile = resolveProfile(contact)
      if (profile) {
        if (profile.logo) {
          return profile.logo
        }
      }
    }
  }

  if (item.type == "vendor") {
    return item.logo
  }
}
