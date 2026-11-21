"use client";

import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { useActionState, useState } from "react";
import { loginAction } from "@/app/admin/actions";

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, undefined);
  const [show, setShow] = useState(false);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="password" className="a-label">
          პაროლი
        </label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={show ? "text" : "password"}
            autoComplete="current-password"
            required
            autoFocus
            className="a-input pr-11"
          />
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            aria-label={show ? "პაროლის დამალვა" : "პაროლის ჩვენება"}
            className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted hover:text-ink"
          >
            {show ? <EyeOff className="size-[18px]" /> : <Eye className="size-[18px]" />}
          </button>
        </div>
      </div>
      {state?.error && (
        <p role="alert" className="rounded-xl bg-bad/10 px-3 py-2 text-[13px] font-semibold text-bad">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className="a-btn-primary w-full min-h-12">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Lock className="size-4" />}
        შესვლა
      </button>
    </form>
  );
}
