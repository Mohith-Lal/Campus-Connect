// API-Ready Campus Portal Data Structures
// Ready for backend integration (e.g., Supabase / REST / GraphQL)

export const studentProfile = null

export const todayClasses = []

export const campusTickerItems = []

export const campusEvents = []

export const campusStudySpots = []

export const initialAnnouncements = []

export const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']

export const initialFacultyDirectory = []

export const initialUrgentAlerts = []

/**
 * Computes logical faculty availability for a given day from their timetable + live status override.
 */
export function computeFacultyAvailability(faculty, day = 'Mon') {
  if (!faculty) {
    return {
      label: 'No schedule available',
      tone: 'busy',
      officeHourSlots: [],
      daySlots: [],
    }
  }

  const timetable = Array.isArray(faculty.timetable) ? faculty.timetable : []
  const daySlots = timetable.filter((slot) => slot.day === day)
  const officeHourSlots = daySlots.filter((slot) => slot.type === 'office-hours')

  if (faculty.liveStatus === 'available') {
    return {
      label: officeHourSlots.length > 0 ? 'Available · Office Hours' : 'Available',
      tone: 'available',
      officeHourSlots,
      daySlots,
    }
  }
  if (faculty.liveStatus === 'in-class') {
    return {
      label: 'In Class',
      tone: 'in-class',
      officeHourSlots,
      daySlots,
    }
  }
  return {
    label: faculty.liveStatus === 'busy' ? 'Busy' : 'No schedule available',
    tone: faculty.liveStatus === 'busy' ? 'busy' : 'busy',
    officeHourSlots,
    daySlots,
  }
}
