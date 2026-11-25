use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::launch::Spawned;
use crate::pty::{PtyError, PtyManager, SpawnRequest};
use crate::shells::install::{self, InstallPlan};
use crate::shells::{DetectedShell, ShellsState, UPDATED_EVENT, detect};

/// Finds installed shells and emits `shells-updated`. `force` (Rescan) ignores cached versions.
#[tauri::command]
pub async fn shells_detect(app: AppHandle, force: bool) -> Result<Vec<DetectedShell>, String> {
    let handle = app.clone();
    let shells =
        tauri::async_runtime::spawn_blocking(move || handle.state::<ShellsState>().detect(force))
            .await
            .map_err(|e| format!("shell detection stopped: {e}"))?;
    let _ = app.emit(UPDATED_EVENT, &shells);
    Ok(shells)
}

/// Where detection looks, shown while it runs.
#[tauri::command]
pub async fn shells_locations() -> Vec<String> {
    detect::locations()
}

/// Manifest shells that aren't installed and have an install method on this OS.
#[tauri::command]
pub async fn shells_installable(shells: State<'_, ShellsState>) -> Result<Vec<InstallPlan>, ()> {
    Ok(install::installable(&shells.installed_ids()))
}

/// Runs the install for `shell_id` in a new terminal session. `argv` is the command the user
/// was shown; it must match the plan built here, so nothing runs that wasn't seen first.
#[tauri::command]
pub async fn shells_install(
    app: AppHandle,
    ptys: State<'_, PtyManager>,
    shell_id: String,
    argv: Vec<String>,
    cols: u16,
    rows: u16,
    output: Channel<InvokeResponseBody>,
) -> Result<Spawned, PtyError> {
    let refused = |reason: String| PtyError::Spawn {
        shell: format!("the {shell_id} install"),
        reason,
    };
    let plan = install::plan_install(&shell_id)
        .inspect_err(|e| log::warn!("install of {shell_id} refused: {e}"))
        .map_err(refused)?;
    if plan.argv != argv {
        return Err(refused(
            "the command changed since it was shown. Open the installer again".into(),
        ));
    }
    if !plan.package_manager_found {
        return Err(refused(format!("{} isn't installed", plan.manager)));
    }
    log::info!("installing {shell_id}: {}", plan.argv.join(" "));
    let (program, args) = plan.argv.split_first().expect("a plan has a program");
    let request = SpawnRequest {
        program: program.into(),
        args: Some(args.to_vec()),
        env: Vec::new(),
        cwd: None,
        cols,
        rows,
    };
    let id = ptys.spawn(app, request, Some(output))?;
    Ok(Spawned {
        id,
        shell: program.into(),
        shell_id: None,
        shell_name: plan.method,
        fallback_from: None,
        profile: None,
    })
}
