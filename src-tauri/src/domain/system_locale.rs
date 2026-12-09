use crate::domain::settings::Locale;
use crate::domain::system::GameSystem;

/// English label and its Italian translation, for every label the built-in systems ship.
const ITALIAN: [(&str, &str); 143] = [
    ("Generic", "Generico"),
    ("HP max", "PF max"),
    ("Defense", "Difesa"),
    ("AC", "CA"),
    ("Initiative", "Iniziativa"),
    ("Speed", "Velocità"),
    ("Abilities", "Caratteristiche"),
    ("STR", "FOR"),
    ("DEX", "DES"),
    ("CON", "COS"),
    ("INT", "INT"),
    ("WIS", "SAG"),
    ("CHA", "CAR"),
    ("Proficiency bonus", "Bonus di competenza"),
    ("Passive Perception", "Percezione passiva"),
    ("Challenge", "Grado di sfida"),
    ("Blinded", "Accecato"),
    ("Charmed", "Affascinato"),
    ("Deafened", "Assordato"),
    ("Exhaustion", "Sfinimento"),
    ("Frightened", "Spaventato"),
    ("Grappled", "Afferrato"),
    ("Incapacitated", "Incapacitato"),
    ("Invisible", "Invisibile"),
    ("Paralyzed", "Paralizzato"),
    ("Petrified", "Pietrificato"),
    ("Poisoned", "Avvelenato"),
    ("Prone", "Prono"),
    ("Restrained", "Trattenuto"),
    ("Stunned", "Stordito"),
    ("Unconscious", "Privo di sensi"),
    ("Hidden", "Nascosto"),
    ("Marked", "Marcato"),
    ("Common", "Comune"),
    ("Uncommon", "Non comune"),
    ("Rare", "Raro"),
    ("Very rare", "Molto raro"),
    ("Legendary", "Leggendario"),
    ("Artifact", "Artefatto"),
    ("Ability modifiers", "Modificatori di caratteristica"),
    ("Defenses", "Difese"),
    ("Level", "Livello"),
    ("Fortitude", "Tempra"),
    ("Reflex", "Riflessi"),
    ("Will", "Volontà"),
    ("Perception", "Percezione"),
    ("Clumsy", "Maldestro"),
    ("Concealed", "Nascosto in parte"),
    ("Confused", "Confuso"),
    ("Dazzled", "Abbagliato"),
    ("Doomed", "Condannato"),
    ("Drained", "Prosciugato"),
    ("Dying", "Morente"),
    ("Enfeebled", "Indebolito"),
    ("Fatigued", "Affaticato"),
    ("Fleeing", "In fuga"),
    ("Grabbed", "Afferrato"),
    ("Immobilized", "Immobilizzato"),
    ("Off-guard", "Impreparato"),
    ("Sickened", "Nauseato"),
    ("Slowed", "Rallentato"),
    ("Stupefied", "Stupefatto"),
    ("Wounded", "Ferito"),
    ("Pathfinder 2e (ORC)", "Pathfinder 2e (ORC)"),
    ("Aspects", "Aspetti"),
    ("Stress and consequences", "Stress e conseguenze"),
    ("High Concept", "Concetto"),
    ("Trouble", "Guaio"),
    ("Other aspects", "Altri aspetti"),
    ("Skills", "Abilità"),
    ("Stunts", "Maneggi"),
    ("Physical stress", "Stress fisico"),
    ("Mental stress", "Stress mentale"),
    ("Mild consequence", "Conseguenza lieve"),
    ("Moderate consequence", "Conseguenza moderata"),
    ("Severe consequence", "Conseguenza grave"),
    ("Refresh", "Ricarica"),
    ("Fate points", "Punti Fato"),
    ("Boost", "Slancio"),
    ("Taken out", "Fuori combattimento"),
    ("Fate Core", "Fate Core"),
    ("Approaches", "Approcci"),
    ("Careful", "Accurato"),
    ("Clever", "Astuto"),
    ("Flashy", "Appariscente"),
    ("Forceful", "Vigoroso"),
    ("Quick", "Rapido"),
    ("Sneaky", "Furtivo"),
    ("Stress", "Stress"),
    ("Fate Accelerated", "Fate Accelerato"),
    ("Hunt", "Cacciare"),
    ("Study", "Studiare"),
    ("Survey", "Scrutare"),
    ("Tinker", "Armeggiare"),
    ("Finesse", "Destrezza"),
    ("Prowl", "Muoversi furtivi"),
    ("Skirmish", "Schermaglia"),
    ("Wreck", "Distruggere"),
    ("Attune", "Sintonizzarsi"),
    ("Command", "Comandare"),
    ("Consort", "Socializzare"),
    ("Sway", "Persuadere"),
    ("Trauma", "Trauma"),
    ("Tier", "Grado"),
    ("Harm", "Ferite"),
    ("Insight", "Intuizione"),
    ("Prowess", "Prodezza"),
    ("Resolve", "Risolutezza"),
    ("Status", "Stato"),
    ("Cold", "Freddo"),
    ("Haunted", "Tormentato"),
    ("Obsessed", "Ossessionato"),
    ("Paranoid", "Paranoico"),
    ("Reckless", "Sconsiderato"),
    ("Soft", "Debole"),
    ("Unstable", "Instabile"),
    ("Vicious", "Spietato"),
    ("Forged in the Dark", "Forged in the Dark"),
    ("Characteristics", "Caratteristiche"),
    ("SIZ", "DIM"),
    ("POW", "POT"),
    ("APP", "FAS"),
    ("Power points", "Punti potere"),
    ("Damage bonus", "Bonus al danno"),
    ("Move", "Movimento"),
    ("Armor", "Armatura"),
    ("Bleeding", "Sanguinante"),
    ("Basic Roleplaying (ORC)", "Basic Roleplaying (ORC)"),
    ("Stat pools", "Riserve"),
    ("Target number", "Numero bersaglio"),
    ("Health", "Salute"),
    ("Damage inflicted", "Danno inflitto"),
    ("Movement", "Movimento"),
    ("Might pool", "Riserva di Might"),
    ("Speed pool", "Riserva di Speed"),
    ("Intellect pool", "Riserva di Intellect"),
    ("Effort", "Impegno"),
    ("Modifications", "Modifiche"),
    ("Combat notes", "Note di combattimento"),
    ("Impaired", "Compromesso"),
    ("Debilitated", "Debilitato"),
    ("Dead", "Morto"),
    ("Cypher System", "Cypher System"),
];

impl GameSystem {
    /// Translates the labels of a built-in system; labels without a translation stay as they are.
    pub fn localized(mut self, locale: Locale) -> Self {
        if locale == Locale::En {
            return self;
        }
        let translate = |label: &mut String| {
            if let Some((_, it)) = ITALIAN.iter().find(|(en, _)| en == label) {
                *label = (*it).into();
            }
        };
        translate(&mut self.name);
        self.fields.iter_mut().for_each(|f| translate(&mut f.label));
        self.groups.iter_mut().for_each(|g| translate(&mut g.label));
        self.conditions
            .iter_mut()
            .for_each(|c| translate(&mut c.label));
        self.rarities
            .iter_mut()
            .for_each(|r| translate(&mut r.label));
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::domain::system::built_in_systems;

    fn labels(system: &GameSystem) -> Vec<&str> {
        let fields = system.fields.iter().map(|f| f.label.as_str());
        let groups = system.groups.iter().map(|g| g.label.as_str());
        let conditions = system.conditions.iter().map(|c| c.label.as_str());
        let rarities = system.rarities.iter().map(|r| r.label.as_str());
        fields
            .chain(groups)
            .chain(conditions)
            .chain(rarities)
            .collect()
    }

    #[test]
    fn english_keeps_the_shipped_labels() {
        let system = built_in_systems().remove(1);

        assert_eq!(system.clone().localized(Locale::En), system);
    }

    #[test]
    fn italian_translates_every_label_of_the_built_in_systems() {
        for system in built_in_systems() {
            let english = labels(&system).join("|");
            let italian = system.localized(Locale::It);

            let missing: Vec<_> = labels(&italian)
                .into_iter()
                .filter(|l| ITALIAN.iter().all(|(_, it)| it != l))
                .collect();
            assert!(missing.is_empty(), "untranslated in {english}: {missing:?}");
        }
    }

    #[test]
    fn italian_keeps_keys_and_translates_names() {
        let system = built_in_systems().remove(1);

        let italian = system.clone().localized(Locale::It);

        let keys = |s: &GameSystem| s.fields.iter().map(|f| f.key.clone()).collect::<Vec<_>>();
        assert_eq!(keys(&italian), keys(&system));
        assert_eq!(italian.fields[1].label, "CA");
        assert_eq!(italian.conditions[0].label, "Accecato");
    }
}
