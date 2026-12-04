// Evita abrir uma janela de console junto com o app no Windows (modo release).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    sistema_barbosa_lib::run()
}
