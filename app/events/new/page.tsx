"use client";

/**
 * Adding an event, on a page of its own.
 *
 * A new event asks for sixteen fields — dates, venue, highlights, a call to
 * action — and is usually written from notes rather than filled in from
 * memory. A dialog made that a scroll inside a scroll, with the list behind
 * it doing nothing useful. Editing stays a dialog, where the change is
 * normally a field or two and the list is worth keeping in view.
 */
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "../../components/ui";
import EventForm from "../EventForm";
import styles from "./page.module.css";

export default function NewEventPage() {
  const router = useRouter();

  /**
   * Both outcomes land back on the list.
   *
   * `push`, not `back`: this page is reachable by its own URL, so there is
   * not always a list behind it to return to.
   */
  const toList = () => router.push("/events");

  return (
    <>
      <PageHeader
        eyebrow="Events"
        title="Add an event"
        lede="This goes straight onto the public events page once saved. Only the title, label, summary, when-in-words and the call to action are required."
        actions={
          <Link href="/events" className="btn">
            <ArrowLeft size={14} aria-hidden="true" />
            Back to events
          </Link>
        }
      />

      <div className={styles.sheet}>
        <EventForm
          event={null}
          onSaved={toList}
          onCancel={toList}
          submitLabel="Publish event"
        />
      </div>
    </>
  );
}
