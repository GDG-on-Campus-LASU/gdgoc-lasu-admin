"use client";

/**
 * Editing an event, in place.
 *
 * Creating one happens on its own page instead — see app/events/new. A new
 * event asks for sixteen fields and is usually written from notes, which is
 * more than a dialog should hold; editing is normally a change to one or two
 * of them, and keeping it here means not losing the list behind it.
 *
 * The form is shared between both, so the two cannot drift apart.
 */
import Modal from "../components/Modal";
import type { GdgEvent } from "../lib/api/types";
import EventForm from "./EventForm";

export default function EventDialog({
  event,
  onClose,
}: {
  /** The event being edited, or null when the dialog is closed. */
  event: GdgEvent | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={event !== null}
      title="Edit event"
      subtitle={event?.title}
      onClose={onClose}
      width="wide"
    >
      {/* Keyed so switching rows rebuilds the form rather than carrying the
          previous event's edits across. */}
      {event !== null && (
        <EventForm
          key={event.id}
          event={event}
          onSaved={onClose}
          onCancel={onClose}
        />
      )}
    </Modal>
  );
}
