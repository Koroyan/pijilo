"use client";

import { Loader2 } from "lucide-react";
import { useActionState } from "react";
import { orderNoteAction, requestNoteAction } from "@/app/admin/actions";

export function NoteForm({ kind, id, note }: { kind: "order" | "request"; id: string; note: string }) {
  const [state, action, pending] = useActionState(kind === "order" ? orderNoteAction : requestNoteAction, undefined);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      <textarea name="note" defaultValue={note} rows={3} placeholder="მაგ. გაგზავნილია კურიერით, ტრეკინგი…" className="a-input min-h-24 py-2.5" />
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className="a-btn-dark">
          {pending && <Loader2 className="size-4 animate-spin" />}
          შენახვა
        </button>
        {state?.message && <span className="text-[13px] font-semibold text-good">{state.message}</span>}
      </div>
    </form>
  );
}
