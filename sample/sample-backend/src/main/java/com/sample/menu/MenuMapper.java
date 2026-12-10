package com.sample.menu;

@Mapper
public interface MenuMapper {
    List<Menu> selectMenusByRole(String roleCd);
}
