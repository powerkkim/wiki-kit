package com.sample.claim;

@Mapper
public interface ClaimStatMapper {

    @Select("SELECT c.STATUS_CD, COUNT(*) AS CNT "
          + "FROM TB_CLAIM c "
          + "GROUP BY c.STATUS_CD")
    Map<String, Object> summary();
}
