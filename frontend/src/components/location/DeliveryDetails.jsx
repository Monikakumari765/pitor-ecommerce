export default function DeliveryDetails({ location }) {
  return (
    <span className="block rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-950">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-semibold">{location.district}, {location.state}</span>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-forest">{location.badge}</span>
      </span>
      <span className="mt-1 block">{location.eta}</span>
      {location.codAvailable && <span className="block text-xs">COD Available</span>}
    </span>
  );
}
