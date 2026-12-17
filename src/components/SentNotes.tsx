/** After a stored enquiry: anything about the selection the visitor should know. Nothing is ever left out without being said here. */
export function SentNotes({ omitted, checked, referenceLost }: { omitted?: string[]; checked?: boolean; referenceLost?: string }) {
  return (
    <>
      {omitted && omitted.length > 0 && <p className="muted" role="note" data-sent-omitted>{omitted.length === 1 ? "One selected technology is" : `${omitted.length} selected technologies are`} no longer available on our site and {omitted.length === 1 ? "was" : "were"} not included: {omitted.join(", ")}. Our team has been told, so you do not need to send it again.</p>}
      {referenceLost && <p className="muted" role="note" data-sent-reference-lost>{referenceLost} is no longer published, so it was not attached as the reference project. Our team has been told.</p>}
      {checked === false && <p className="muted" role="note" data-sent-unchecked>We received your full selection. We could not check it against our catalogue at that moment, so our team will confirm it with you.</p>}
    </>
  );
}
