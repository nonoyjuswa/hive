export type StudentStatus = 'Cleared' | 'With Lackings'

// This is the shared rule used by every screen and export:
// a student is cleared only when there are no unsettled items.
export function calculateStudentStatus(unsettledItemCount: number): StudentStatus {
  return unsettledItemCount === 0 ? 'Cleared' : 'With Lackings'
}
