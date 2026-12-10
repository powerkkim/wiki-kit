package com.sample.menu;

@RestController
@RequestMapping("/api/menus")
public class MenuController {
    private final MenuMapper menuMapper;

    @GetMapping("/my")
    public List<Menu> myMenus(@AuthenticationPrincipal LoginUser user) {
        return menuMapper.selectMenusByRole(user.getRoleCd());
    }
}
