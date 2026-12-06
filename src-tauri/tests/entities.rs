mod common;

use common::*;
use rstest::rstest;
use serde_json::json;
use taleward_lib::commands::campaign::with_open;
use taleward_lib::commands::entities::{create, duplicate, favorite, get, list, update};
use taleward_lib::domain::entity::{
    Doc, EntityData, EntityInput, EntityType, ItemData, LinkKind, NpcData, SpellData,
};
use taleward_lib::error::AppError;

fn body(lines: &[&str]) -> Doc {
    let paragraphs: Vec<_> = lines
        .iter()
        .map(|l| json!({"type":"paragraph","content":[{"type":"text","text":l}]}))
        .collect();
    serde_json::from_value(json!({"type":"doc","content":paragraphs})).unwrap()
}

#[rstest]
#[case::quest(EntityType::Quest)]
#[case::npc(EntityType::Npc)]
#[case::faction(EntityType::Faction)]
#[case::place(EntityType::Place)]
#[case::item(EntityType::Item)]
#[case::spell(EntityType::Spell)]
#[case::journal(EntityType::Journal)]
#[case::note(EntityType::Note)]
#[case::rule(EntityType::Rule)]
fn creates_every_supported_type(world: World, #[case] entity_type: EntityType) {
    let created = create(&world.state, input(entity_type, "  Thing ")).unwrap();

    assert_eq!(created.name, "Thing");
    assert_eq!(created.entity_type, entity_type);
    assert_eq!(get(&world.state, &created.id).unwrap(), created);
    assert_eq!(
        list(&world.state, entity_type, None, false).unwrap().len(),
        1
    );
}

#[rstest]
fn typed_data_survives_a_round_trip(world: World) {
    let mut item = input(EntityType::Item, "Sword");
    item.data = EntityData::Item(ItemData {
        value: Some(15.5),
        attack: Some("1d8".into()),
        attack_bonus: Some(1),
        ..Default::default()
    });
    let mut spell = input(EntityType::Spell, "Fireball");
    spell.data = EntityData::Spell(SpellData {
        concentration: true,
        damage: Some("8d6".into()),
        ..Default::default()
    });

    for input in [item, spell] {
        let created = create(&world.state, input.clone()).unwrap();
        assert_eq!(created.data, input.data);
    }
}

#[rstest]
fn npc_stats_keep_their_value_kinds(world: World) {
    let mut npc = input(EntityType::Npc, "Aria");
    npc.data = serde_json::from_value(json!({
        "type": "npc", "stats": {"hp": 12, "alignment": "chaotic", "boss": true}
    }))
    .unwrap();

    let created = create(&world.state, npc.clone()).unwrap();

    assert_eq!(created.data, npc.data);
}

#[rstest]
#[case::blank_name(|i: &mut EntityInput| i.name = "   ".into())]
#[case::type_mismatch(|i: &mut EntityInput| i.entity_type = EntityType::Place)]
#[case::negative_value(|i: &mut EntityInput| {
    i.entity_type = EntityType::Item;
    i.data = EntityData::Item(ItemData { value: Some(-1.0), ..Default::default() });
})]
fn invalid_input_is_rejected(world: World, #[case] break_it: fn(&mut EntityInput)) {
    let mut bad = input(EntityType::Npc, "Aria");
    break_it(&mut bad);

    assert!(matches!(
        create(&world.state, bad),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn references_must_exist_and_match(world: World) {
    let place_folder = folder(&world, "place", "Towns", None);
    let mut with_asset = input(EntityType::Npc, "A");
    with_asset.image_asset_id = Some("ghost".into());

    assert!(matches!(
        create(&world.state, with_asset),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        create(
            &world.state,
            in_folder(input(EntityType::Npc, "B"), "ghost")
        ),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        create(
            &world.state,
            in_folder(input(EntityType::Npc, "C"), &place_folder.id)
        ),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn an_existing_asset_is_accepted(world: World) {
    with_open(&world.state, |open| {
        open.conn.execute(
            "INSERT INTO assets (id, sha256, file_name, mime, created_at) VALUES ('img','h','f','image/png','n')",
            [],
        )?;
        Ok(())
    })
    .unwrap();
    let mut npc = input(EntityType::Npc, "A");
    npc.image_asset_id = Some("img".into());

    assert_eq!(
        create(&world.state, npc).unwrap().image_asset_id.as_deref(),
        Some("img")
    );
}

#[rstest]
fn body_text_is_derived_on_every_save(world: World) {
    let mut npc = input(EntityType::Npc, "Aria");
    npc.body = Some(body(&["First line", "Second line"]));
    let created = create(&world.state, npc.clone()).unwrap();
    assert_eq!(
        created.body_text.as_deref(),
        Some("First line\nSecond line")
    );
    assert_eq!(created.body, npc.body);

    npc.body = Some(body(&["Changed"]));
    let updated = update(&world.state, &created.id, npc.clone()).unwrap();
    assert_eq!(updated.body_text.as_deref(), Some("Changed"));

    npc.body = None;
    let cleared = update(&world.state, &created.id, npc).unwrap();
    assert_eq!((cleared.body, cleared.body_text), (None, None));
}

#[rstest]
fn update_replaces_fields_and_keeps_identity(world: World) {
    let created = make(&world, EntityType::Npc, "Aria");
    let mut changed = input(EntityType::Npc, "Aria the Bold");
    changed.data = EntityData::Npc(NpcData {
        notes_gear: "rope".into(),
        ..Default::default()
    });

    let updated = update(&world.state, &created.id, changed).unwrap();

    assert_eq!(updated.id, created.id);
    assert_eq!(updated.created_at, created.created_at);
    assert_eq!(updated.name, "Aria the Bold");
}

#[rstest]
fn update_rejects_a_type_change_and_unknown_ids(world: World) {
    let created = make(&world, EntityType::Npc, "Aria");

    assert!(matches!(
        update(&world.state, &created.id, input(EntityType::Place, "Aria")),
        Err(AppError::InvalidInput(_))
    ));
    assert!(matches!(
        update(&world.state, "ghost", input(EntityType::Npc, "x")),
        Err(AppError::NotFound(_))
    ));
}

#[rstest]
fn update_into_another_folder_appends_there(world: World) {
    let target = folder(&world, "npc", "Allies", None);
    make_in(&world, EntityType::Npc, "Existing", &target.id);
    let moved = make(&world, EntityType::Npc, "Mover");

    update(
        &world.state,
        &moved.id,
        in_folder(input(EntityType::Npc, "Mover"), &target.id),
    )
    .unwrap();

    assert_eq!(
        names(&npcs(&world, Some(&target.id))),
        ["Existing", "Mover"]
    );
}

#[rstest]
fn favorite_toggles(world: World) {
    let created = make(&world, EntityType::Npc, "Aria");

    assert!(favorite(&world.state, &created.id, true).unwrap().favorite);
    assert!(!favorite(&world.state, &created.id, false).unwrap().favorite);
}

#[rstest]
fn list_scopes_by_folder_and_subfolders(world: World) {
    let parent = folder(&world, "npc", "Parent", None);
    let child = folder(&world, "npc", "Child", Some(&parent.id));
    make(&world, EntityType::Npc, "Root");
    make_in(&world, EntityType::Npc, "InParent", &parent.id);
    make_in(&world, EntityType::Npc, "InChild", &child.id);
    make(&world, EntityType::Place, "OtherType");
    let ask = |folder: Option<&str>, sub: bool| {
        let found = list(&world.state, EntityType::Npc, folder, sub).unwrap();
        found.iter().map(|e| e.name.clone()).collect::<Vec<_>>()
    };

    assert_eq!(ask(None, false), ["Root"]);
    assert_eq!(ask(None, true), ["Root", "InParent", "InChild"]);
    assert_eq!(ask(Some(&parent.id), false), ["InParent"]);
    assert_eq!(ask(Some(&parent.id), true), ["InParent", "InChild"]);
}

#[rstest]
fn operations_need_an_open_campaign() {
    let state = taleward_lib::commands::campaign::AppState::default();

    assert_eq!(get(&state, "x").unwrap_err(), AppError::NoCampaignOpen);
}

#[rstest]
fn npc_links_are_replaced_on_save(world: World) {
    let spell = make(&world, EntityType::Spell, "Fireball");
    let other_spell = make(&world, EntityType::Spell, "Shield");
    let item = make(&world, EntityType::Item, "Rope");
    let mut npc = input(EntityType::Npc, "Aria");
    npc.links = vec![
        link(&item.id, LinkKind::HasItem, 2.0),
        link(&spell.id, LinkKind::HasSpell, 1.0),
    ];
    let created = create(&world.state, npc.clone()).unwrap();
    assert_eq!(created.links, npc.links);

    npc.links = vec![link(&other_spell.id, LinkKind::HasSpell, 1.0)];
    let updated = update(&world.state, &created.id, npc.clone()).unwrap();

    assert_eq!(updated.links, npc.links);
}

#[rstest]
#[case::spell_slot_with_item(EntityType::Item, LinkKind::HasSpell)]
#[case::item_slot_with_spell(EntityType::Spell, LinkKind::HasItem)]
#[case::item_slot_with_npc(EntityType::Npc, LinkKind::HasItem)]
fn links_to_the_wrong_type_are_rejected(
    world: World,
    #[case] target_type: EntityType,
    #[case] kind: LinkKind,
) {
    let target = make(&world, target_type, "Target");
    let mut npc = input(EntityType::Npc, "Aria");
    npc.links = vec![link(&target.id, kind, 1.0)];

    assert!(matches!(
        create(&world.state, npc),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn link_lists_must_be_well_formed(world: World) {
    let spell = make(&world, EntityType::Spell, "Fireball");
    let mut missing = input(EntityType::Npc, "A");
    missing.links = vec![link("ghost", LinkKind::HasSpell, 1.0)];
    let mut twice = input(EntityType::Npc, "B");
    twice.links = vec![
        link(&spell.id, LinkKind::HasSpell, 1.0),
        link(&spell.id, LinkKind::HasSpell, 2.0),
    ];
    let mut on_a_place = input(EntityType::Place, "C");
    on_a_place.links = vec![link(&spell.id, LinkKind::HasSpell, 1.0)];

    assert!(matches!(
        create(&world.state, missing),
        Err(AppError::NotFound(_))
    ));
    assert!(matches!(
        create(&world.state, twice),
        Err(AppError::InvalidInput(_))
    ));
    assert!(matches!(
        create(&world.state, on_a_place),
        Err(AppError::InvalidInput(_))
    ));
}

#[rstest]
fn duplicate_copies_content_and_links_right_after_the_original(world: World) {
    let spell = make(&world, EntityType::Spell, "Fireball");
    let mut npc = input(EntityType::Npc, "Aria");
    npc.body = Some(body(&["Hello"]));
    npc.links = vec![link(&spell.id, LinkKind::HasSpell, 1.0)];
    let original = create(&world.state, npc).unwrap();
    make(&world, EntityType::Npc, "Later");
    favorite(&world.state, &original.id, true).unwrap();

    let copy = duplicate(&world.state, &original.id, "Aria (copy)").unwrap();

    assert_eq!(copy.name, "Aria (copy)");
    assert_ne!(copy.id, original.id);
    assert_eq!(
        (copy.body.clone(), copy.data.clone()),
        (original.body, original.data)
    );
    assert_eq!(copy.links, original.links);
    assert!(!copy.favorite);
    assert_eq!(names(&npcs(&world, None)), ["Aria", "Aria (copy)", "Later"]);
}

#[rstest]
fn duplicate_uses_the_trimmed_given_name(world: World) {
    let original = make(&world, EntityType::Npc, "Aria");

    let copy = duplicate(&world.state, &original.id, "  Aria (copia) ").unwrap();

    assert_eq!(copy.name, "Aria (copia)");
}

#[rstest]
fn duplicate_refuses_an_empty_name(world: World) {
    let original = make(&world, EntityType::Npc, "Aria");

    assert!(duplicate(&world.state, &original.id, "  ").is_err());
    assert_eq!(npcs(&world, None).len(), 1);
}

#[rstest]
fn create_with_favorite_is_a_single_undo_step(world: World) {
    let mut starred = input(EntityType::Npc, "Aria");
    starred.favorite = true;

    let created = create(&world.state, starred).unwrap();
    assert!(created.favorite);
    taleward_lib::undo::undo(&world.state).unwrap();

    assert!(npcs(&world, None).is_empty());
}

#[rstest]
fn update_sets_favorite_and_refreshes_updated_at(world: World) {
    let npc = make(&world, EntityType::Npc, "Aria");
    taleward_lib::commands::campaign::with_open(&world.state, |open| {
        open.conn.execute(
            "UPDATE entities SET updated_at = '2000-01-01T00:00:00.000Z'",
            [],
        )?;
        Ok(())
    })
    .unwrap();
    let mut changed = input(EntityType::Npc, "Aria");
    changed.favorite = true;

    let updated = update(&world.state, &npc.id, changed).unwrap();

    assert!(updated.favorite);
    assert_ne!(updated.updated_at, "2000-01-01T00:00:00.000Z");
    assert_eq!(npcs(&world, None)[0].updated_at, updated.updated_at);
}

#[rstest]
#[case::no_body(None, "")]
#[case::short_line(Some(vec!["Quiet innkeeper".into()]), "Quiet innkeeper")]
#[case::first_non_empty_line_trimmed(Some(vec!["".into(), "  Hello  ".into(), "second".into()]), "Hello")]
#[case::exactly_at_the_limit(Some(vec!["a".repeat(140)]), "a".repeat(140))]
#[case::long_line_is_cut(Some(vec!["a".repeat(141)]), format!("{}…", "a".repeat(140)))]
#[case::multibyte_cut_on_a_char_boundary(Some(vec!["è".repeat(200)]), format!("{}…", "è".repeat(140)))]
fn list_excerpt_is_the_first_non_empty_line_cut_to_140_chars(
    world: World,
    #[case] lines: Option<Vec<String>>,
    #[case] expected: impl Into<String>,
) {
    let mut npc = input(EntityType::Npc, "Aria");
    npc.body = lines.map(|l| body(&l.iter().map(String::as_str).collect::<Vec<_>>()));
    create(&world.state, npc).unwrap();

    let listed = npcs(&world, None);

    assert_eq!(listed[0].excerpt, expected.into());
}
