/** Title in the header of a match. On phones only the room code fits next to the buttons: "Sala ABCD" becomes "ABCD". */
export function RoomTitle({ title }: { title: string }) {
  const code = /^(.*\bsala )(\S+)$/i.exec(title);
  if (!code) return title;
  return (
    <>
      <span className="max-sm:hidden">{code[1]}</span>
      {code[2]}
    </>
  );
}
