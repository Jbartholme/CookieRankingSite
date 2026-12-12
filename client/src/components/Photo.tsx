import type { CookieDto } from "../../../src/shared/types";

// A cookie photo, or a neutral "Photo coming" tile until the host uploads one.
export function Photo({ cookie, onOpen, large }: { cookie: Pick<CookieDto, "name" | "photoUrl">; onOpen?: () => void; large?: boolean }) {
  const inner = cookie.photoUrl ? (
    <img src={cookie.photoUrl} alt={cookie.name} loading={large ? "eager" : "lazy"} decoding="async" />
  ) : (
    <div className="art">Photo coming</div>
  );
  if (!onOpen) return <div className={`photo${large ? " large" : ""}`}>{inner}</div>;
  return (
    <button type="button" className="photo" aria-label={`Enlarge photo of ${cookie.name}`} onClick={onOpen}>
      {inner}
    </button>
  );
}
