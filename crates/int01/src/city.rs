//! Synthetic demo cities. Only the standalone Market selects one. Signed modes stay in Lancaster.
use int01::Point;
use std::sync::OnceLock;

pub struct City {
    pub name: &'static str,
    /// Drivers 1, 4 and 5 wait at the first three places.
    pub places: [(&'static str, f64, f64); 4],
}

pub const LANCASTER: City = City {
    name: "lancaster",
    places: [
        ("lan-dalton-sq", 54.0472, -2.7988),
        ("lan-station", 54.0488, -2.8077),
        ("lan-uni", 54.0104, -2.7877),
        ("lan-rli", 54.0424, -2.7981),
    ],
};
pub const PARIS: City = City {
    name: "paris",
    places: [
        ("par-louvre", 48.8606, 2.3376),
        ("par-gare-du-nord", 48.8809, 2.3553),
        ("par-eiffel", 48.8584, 2.2945),
        ("par-notre-dame", 48.8530, 2.3499),
    ],
};

static CURRENT: OnceLock<&'static City> = OnceLock::new();

impl City {
    pub fn named(name: &str) -> Option<&'static City> {
        [&LANCASTER, &PARIS].into_iter().find(|c| c.name == name)
    }

    pub fn point(&self, id: &str) -> Option<Point> {
        let &(_, lat, lng) = self.places.iter().find(|p| p.0 == id)?;
        Point::new(lat, lng).ok()
    }

    pub fn home(&self, driver: u64) -> Option<Point> {
        let index = [1, 4, 5].iter().position(|&id| id == driver)?;
        self.point(self.places[index].0)
    }
}

/// Call once, before serving. An unknown name stops the Market.
pub fn select(name: &str) -> Result<(), String> {
    let city = City::named(name).ok_or_else(|| format!("unknown HUBER_CITY: {name}"))?;
    CURRENT
        .set(city)
        .map_err(|_| "city already selected".to_owned())
}

pub fn current() -> &'static City {
    CURRENT.get().copied().unwrap_or(&LANCASTER)
}

#[cfg(test)]
mod tests {
    use super::*;
    use int01::PresenceStore;

    #[test]
    fn demo_cities_place_three_drivers_within_search_range() {
        // Lancaster stays the default for every signed mode.
        assert_eq!(current().name, LANCASTER.name);
        assert!(City::named("Paris").is_none());
        for city in [&LANCASTER, &PARIS] {
            assert_eq!(City::named(city.name).unwrap().name, city.name);
            assert!(city.home(2).is_none());
            let mut index = int01::Spatial::default();
            for driver in [1, 4, 5] {
                index
                    .publish(
                        int01::Presence {
                            market: 1,
                            driver,
                            available: true,
                            point: city.home(driver).unwrap(),
                            at: 1,
                            seq: driver,
                            accuracy_m: None,
                        },
                        1,
                    )
                    .unwrap();
            }
            // The scripted pickup is the second place, where driver 4 waits.
            let query = int01::Search {
                market: 1,
                center: city.point(city.places[1].0).unwrap(),
                initial_m: 1000,
                limit_m: 8000,
                minimum: 3,
            };
            let found = index
                .discover(&query, 1, &|_| true, &int01::Nearest)
                .unwrap();
            let order: Vec<_> = found.iter().map(|c| c.driver).collect();
            assert_eq!(order, [4, 1, 5]);
        }
        assert!(PARIS.point("lan-station").is_none());
    }
}
