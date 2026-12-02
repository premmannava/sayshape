/**
 * The street map sample: places to eat around Mill Avenue in Tempe, Arizona,
 * framed with fit=pins. The names are made up; the coordinates are real
 * streets a few hundred meters apart, so the plain map stacks them and a
 * street basemap separates them.
 */
export const streetMapSpec = `state picked=""
card
  text "Places to eat near Mill Avenue, Tempe" style=title
  map bind=picked fit=pins controls=true
    pin "Mill Ave Tacos" lat=33.4255 lon=-111.9400 detail="Mexican | Open until 10 pm" tone=accent
    pin "Fifth Street Noodles" lat=33.4262 lon=-111.9372 detail="Vietnamese | Open until 9 pm" tone=accent
    pin "Lakeside Grill" lat=33.4310 lon=-111.9405 detail="American | Patio by Tempe Town Lake" tone=accent
    pin "University Pizza" lat=33.4222 lon=-111.9391 detail="Pizza | Late night" tone=accent
    pin "Ash Avenue Café" lat=33.4268 lon=-111.9432 detail="Breakfast | Opens 7 am" tone=accent
    pin "Farmer Street Kitchen" lat=33.4243 lon=-111.9455 detail="Farm to table" tone=accent
  text "Picked: {picked}" tone=muted if={picked != ''}
`;
