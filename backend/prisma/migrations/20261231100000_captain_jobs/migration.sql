-- Captains now choose their jobs in the Driver app, Food and Grocery delivery too. No table changes.

-- Who was not approved yet had no job ticked: they start with all of them.
UPDATE "drivers" SET "services" = ARRAY['ride', 'parcel', 'outstation', 'food', 'grocery']
WHERE "status" <> 'approved' AND cardinality("services") = 0;

-- Every other captain could deliver for Food and Grocery until now, and goes on doing so.
UPDATE "drivers" SET "services" = "services" || ARRAY['food', 'grocery']
WHERE NOT ("services" && ARRAY['food', 'grocery']);
